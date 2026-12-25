/* eslint-env node */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createFakeDb } from "./fakeDb";

const fakeDb = createFakeDb();
const access = { value: true };
const SHOP = "demo.myshopify.com";

// What the fake Shopify returns.
const shopify = { scopes: ["read_products", "read_orders"], orders: [], ordersError: null, calls: [] };
function fakeAdmin() {
  return {
    graphql: vi.fn(async (query, { variables } = {}) => {
      shopify.calls.push({ query, variables });
      let body;
      if (query.includes("currentAppInstallation")) {
        body = { data: { currentAppInstallation: { accessScopes: shopify.scopes.map((handle) => ({ handle })) } } };
      } else if (query.includes("ReviewRequestOrders")) {
        body = shopify.ordersError
          ? { errors: [{ message: shopify.ordersError }] }
          : { data: { shop: { primaryDomain: { url: "https://shop.example.com" } }, orders: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: shopify.orders } } };
      } else {
        body = { data: {
          shop: { email: "Owner@Shop.example.com", primaryDomain: { url: "https://shop.example.com" } },
          products: { nodes: [{ id: "gid://shopify/Product/111", title: "Classic tee", handle: "classic-tee", onlineStoreUrl: "https://shop.example.com/products/classic-tee" }] },
        } };
      }
      return new Response(JSON.stringify(body));
    }),
  };
}

const klaviyo = vi.fn(async () => {});
const flow = vi.fn(async () => {});
vi.mock("../../db.server", () => ({ default: fakeDb }));
vi.mock("../../shopify.server", () => ({
  authenticate: {
    admin: vi.fn(async () => ({ session: { shop: SHOP }, admin: fakeAdmin() })),
    public: { appProxy: vi.fn(async () => ({ session: { shop: SHOP } })) },
  },
  unauthenticated: { admin: vi.fn(async () => ({ admin: fakeAdmin() })) },
}));
vi.mock("../planGuard.server", () => ({ hasAdvancedAccess: vi.fn(async () => access.value) }));
vi.mock("../klaviyo.server", () => ({ sendKlaviyoEvent: (...a) => klaviyo(...a) }));
vi.mock("../flow.server", () => ({ fireFlowTrigger: (...a) => flow(...a) }));
vi.mock("../events.server", () => ({ notifyIntegrations: vi.fn(async () => {}) }));
vi.mock("../productCards.server", () => ({ getProductCards: vi.fn(async () => []), productExists: vi.fn(async () => true) }));

const rr = await import("../reviewRequests.server");
const route = await import("../../routes/app.review-requests");
const api = await import("../../routes/api.review");

const DAY = 24 * 60 * 60 * 1000;
const T0 = new Date("2026-12-01T00:00:00Z");
const at = (days) => new Date(T0.getTime() + days * DAY);

const product = (id, handle, extra = {}) => ({
  id: `gid://shopify/Product/${id}`, title: `Product ${id}`, handle,
  onlineStoreUrl: `https://shop.example.com/products/${handle}`,
  featuredMedia: { preview: { image: { url: `https://cdn.example.com/${id}.jpg` } } }, ...extra,
});
const order = (n, { fulfilled = at(1), email = `Buyer${n}@Example.com`, products = [product(111, "classic-tee")], cancelled = false } = {}) => ({
  id: `gid://shopify/Order/${n}`, name: `#${1000 + n}`, email, updatedAt: (fulfilled || at(1)).toISOString(),
  cancelledAt: cancelled ? at(2).toISOString() : null,
  customer: { firstName: `Buyer ${n}` },
  fulfillments: fulfilled ? [{ createdAt: fulfilled.toISOString(), status: "SUCCESS" }] : [],
  lineItems: { nodes: products.map((p) => ({ product: p })) },
});

async function turnOn(extra = {}) {
  vi.setSystemTime(T0);
  await rr.saveRequestSetting(SHOP, { enabled: true, delayDays: 7, askForMedia: true, ...extra });
  return rr.getRequestSetting(SHOP);
}
const connect = (...providers) => fakeDb.integration._seed(providers.map((provider, i) => ({ id: i + 1, shop: SHOP, provider, apiKey: "pk_test", connected: true })));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  fakeDb._reset();
  access.value = true;
  Object.assign(shopify, { scopes: ["read_products", "read_orders"], orders: [], ordersError: null, calls: [] });
  klaviyo.mockReset().mockResolvedValue();
  flow.mockReset().mockResolvedValue();
  fakeDb.store._seed([{ id: 1, shop: SHOP, autoPublish: false }]);
});

describe("review request helpers", () => {
  it("uses the earliest successful fulfillment", () => {
    expect(rr.fulfilledAtOf({ fulfillments: [
      { createdAt: at(3).toISOString(), status: "SUCCESS" },
      { createdAt: at(1).toISOString(), status: "CANCELLED" },
      { createdAt: at(2).toISOString(), status: "SUCCESS" },
    ] })).toEqual(at(2));
    expect(rr.fulfilledAtOf({ fulfillments: [{ createdAt: at(1).toISOString(), status: "PENDING" }] })).toBeNull();
  });

  it("lists each product once with a review link, skipping ones not on the Online Store (max 5)", () => {
    const o = order(1, { products: [
      product(111, "classic-tee"), product(111, "classic-tee"), product(112, "mug", { onlineStoreUrl: null }),
      ...[1, 2, 3, 4, 5].map((i) => product(200 + i, `p${i}`)),
    ] });
    const out = rr.orderProducts(o, "https://shop.example.com");
    expect(out).toHaveLength(5);
    expect(out[0]).toEqual({ productId: "111", title: "Product 111", url: "https://shop.example.com/products/classic-tee?tr_write=1", image: "https://cdn.example.com/111.jpg" });
    expect(out.map((p) => p.productId)).not.toContain("112");
  });

  it("describes the coupon without ever giving the code away", () => {
    expect(rr.rewardMessage(null)).toBe("");
    expect(rr.rewardMessage({ enabled: true, code: "" })).toBe("");
    const any = rr.rewardMessage({ enabled: true, code: "THANKS10", mediaOnly: false });
    const media = rr.rewardMessage({ enabled: true, code: "THANKS10", mediaOnly: true });
    expect(any).toMatch(/Leave a review/);
    expect(media).toMatch(/photo or video/);
    for (const m of [any, media]) {
      expect(m).not.toContain("THANKS10");
      expect(m).toMatch(/good or bad/);
    }
    expect(rr.cleanDelay("14")).toBe(14);
    expect(rr.cleanDelay("999")).toBe(7);
  });
});

describe("settings", () => {
  it("starts fresh when turned on, and keeps the start date while it stays on", async () => {
    const s = await turnOn();
    expect(s.startedAt).toEqual(T0);
    expect(s.checkedUntil).toEqual(T0);
    vi.setSystemTime(at(5));
    await rr.saveRequestSetting(SHOP, { enabled: true, delayDays: 14, askForMedia: false });
    expect((await rr.getRequestSetting(SHOP)).startedAt).toEqual(T0);
    await rr.saveRequestSetting(SHOP, { enabled: false, delayDays: 14 });
    vi.setSystemTime(at(9));
    await rr.saveRequestSetting(SHOP, { enabled: true, delayDays: 14 });
    expect((await rr.getRequestSetting(SHOP)).startedAt).toEqual(at(9));
  });
});

describe("reading orders", () => {
  it("queues each newly fulfilled order once, from the start date only", async () => {
    const setting = await turnOn();
    shopify.orders = [
      order(1, { fulfilled: at(1) }),
      order(2, { fulfilled: at(-3) }), // fulfilled before requests were turned on
      order(3, { fulfilled: null }), // not fulfilled yet
      order(4, { fulfilled: at(1), cancelled: true }),
      order(5, { fulfilled: at(1), email: "" }),
      order(6, { fulfilled: at(1), products: [product(300, "gift-card", { onlineStoreUrl: null })] }),
    ];
    vi.setSystemTime(at(2));
    const { queued } = await rr.queueFulfilledOrders(SHOP, fakeAdmin(), setting);
    expect(queued).toBe(1);
    const rows = fakeDb.reviewRequest._rows();
    expect(rows).toEqual([expect.objectContaining({
      orderId: "gid://shopify/Order/1", orderName: "#1001", email: "buyer1@example.com", customer: "Buyer 1",
      fulfilledAt: at(1), sendAfter: at(8), status: "pending",
    })]);
    const q = shopify.calls.find((c) => c.query.includes("ReviewRequestOrders")).variables.q;
    expect(q).toBe(`updated_at:>='${T0.toISOString()}'`);
    expect((await rr.getRequestSetting(SHOP)).checkedUntil).toEqual(at(2));

    // The same order seen again (e.g. updated later) is not queued twice.
    await rr.queueFulfilledOrders(SHOP, fakeAdmin(), await rr.getRequestSetting(SHOP));
    expect(fakeDb.reviewRequest._rows()).toHaveLength(1);
  });

  it("explains when Shopify hasn't approved customer data or order access", async () => {
    const setting = await turnOn();
    connect("klaviyo");
    shopify.ordersError = "This app is not approved to access the Order object. See protected customer data.";
    const r = await rr.runForShop(SHOP, fakeAdmin(), setting);
    expect(r.error).toMatch(/customer emails/);
    expect((await rr.getRequestSetting(SHOP)).lastError).toMatch(/customer emails/);

    shopify.scopes = ["read_products"];
    const r2 = await rr.runForShop(SHOP, fakeAdmin(), setting);
    expect(r2.error).toMatch(/Allow order access/);
    expect(klaviyo).not.toHaveBeenCalled();
  });
});

describe("sending", () => {
  const queue = (rows) => fakeDb.reviewRequest._seed(rows.map((r, i) => ({
    id: i + 1, shop: SHOP, orderId: `gid://shopify/Order/${i + 1}`, orderName: `#${1001 + i}`, email: `buyer${i + 1}@example.com`,
    customer: `Buyer ${i + 1}`, fulfilledAt: at(0), status: "pending", note: null, sentAt: null, createdAt: at(0),
    products: [{ productId: "111", title: "Classic tee", url: "https://shop.example.com/products/classic-tee?tr_write=1", image: "" }],
    ...r,
  })));

  it("sends due requests to Klaviyo and Flow once, with the reward text but no code", async () => {
    const setting = await turnOn();
    connect("klaviyo", "shopify_flow");
    fakeDb.reviewCoupon._seed([{ id: 1, shop: SHOP, enabled: true, code: "SECRET10", mediaOnly: true }]);
    queue([{ sendAfter: at(7) }, { sendAfter: at(9) }]);
    vi.setSystemTime(at(8));
    const r = await rr.sendDueRequests(SHOP, setting, { now: at(8) });
    expect(r).toEqual({ sent: 1, skipped: 0, failed: 0 });

    expect(klaviyo).toHaveBeenCalledTimes(1);
    const [apiKey, ev] = klaviyo.mock.calls[0];
    expect(apiKey).toBe("pk_test");
    expect(ev).toMatchObject({
      metricName: "Review Request", email: "buyer1@example.com", uniqueId: "review-request-gid://shopify/Order/1",
      properties: { order_name: "#1001", customer_name: "Buyer 1", review_url: "https://shop.example.com/products/classic-tee?tr_write=1", product_names: "Classic tee", ask_for_photos: true },
    });
    expect(ev.properties.reward_message).toMatch(/photo or video/);
    expect(flow).toHaveBeenCalledWith(SHOP, expect.objectContaining({
      handle: "review-request-due",
      payload: expect.objectContaining({ "customer email": "buyer1@example.com", "review link": "https://shop.example.com/products/classic-tee?tr_write=1", "ask for photos": "yes" }),
    }));
    expect(JSON.stringify([klaviyo.mock.calls, flow.mock.calls])).not.toContain("SECRET10");

    const rows = fakeDb.reviewRequest._rows();
    expect(rows[0]).toMatchObject({ status: "sent", sentAt: at(8) });
    expect(rows[1].status).toBe("pending");

    await rr.sendDueRequests(SHOP, setting, { now: at(8) });
    expect(klaviyo).toHaveBeenCalledTimes(1);
  });

  it("leaves out products already reviewed, and skips when nothing is left", async () => {
    const setting = await turnOn();
    connect("klaviyo");
    fakeDb.product._seed([{ id: 10, storeId: 1, shopifyProductId: "111" }]);
    fakeDb.review._seed([{ id: 1, storeId: 1, productId: 10, email: "buyer1@example.com", rating: 2, comment: "meh", customer: "B" }]);
    queue([
      { sendAfter: at(7) },
      { sendAfter: at(7), email: "buyer1@example.com", products: [
        { productId: "111", title: "Classic tee", url: "u1", image: "" }, { productId: "112", title: "Mug", url: "u2", image: "" },
      ] },
    ]);
    const r = await rr.sendDueRequests(SHOP, setting, { now: at(8) });
    expect(r).toEqual({ sent: 1, skipped: 1, failed: 0 });
    expect(fakeDb.reviewRequest._rows()[0]).toMatchObject({ status: "skipped", note: "Already reviewed" });
    expect(klaviyo.mock.calls[0][1].properties).toMatchObject({ product_names: "Mug", review_url: "u2" });
  });

  it("skips late requests and shops without a tool, and records failures", async () => {
    const setting = await turnOn();
    queue([{ sendAfter: at(7) }]);
    expect(await rr.sendDueRequests(SHOP, setting, { now: at(8) })).toEqual({ sent: 0, skipped: 1, failed: 0 });
    expect(fakeDb.reviewRequest._rows()[0].note).toBe("No email tool connected");

    connect("klaviyo");
    queue([{ sendAfter: at(1) }, { sendAfter: at(7) }]);
    klaviyo.mockRejectedValue(new Error("Invalid API key"));
    expect(await rr.sendDueRequests(SHOP, setting, { now: at(16) })).toEqual({ sent: 0, skipped: 1, failed: 1 });
    const [late, failed] = fakeDb.reviewRequest._rows();
    expect(late).toMatchObject({ status: "skipped", note: "Too late to ask" });
    expect(failed).toMatchObject({ status: "failed", note: expect.stringContaining("Invalid API key") });
  });
});

describe("Review requests page", () => {
  const post = (fields) => {
    const body = new URLSearchParams(fields);
    return route.action({ request: new Request("https://app.example.com/app/review-requests", { method: "POST", body }) });
  };

  it("is Advanced-only", async () => {
    access.value = false;
    expect(await route.loader({ request: new Request("https://app.example.com/app/review-requests") })).toEqual({ isPro: false });
    expect(await post({ intent: "save", enabled: "1" })).toMatchObject({ ok: false, message: expect.stringMatching(/Advanced/) });
    expect(fakeDb.reviewRequestSetting._rows()).toHaveLength(0);
  });

  it("can't be turned on without order access and an email tool", async () => {
    shopify.scopes = ["read_products"];
    expect(await post({ intent: "save", enabled: "1", delayDays: "7" })).toMatchObject({ ok: false, message: "Allow order access first." });
    shopify.scopes = ["read_orders"];
    expect(await post({ intent: "save", enabled: "1", delayDays: "7" })).toMatchObject({ ok: false, message: "Connect Klaviyo or Shopify Flow first." });
    connect("shopify_flow");
    const res = await post({ intent: "save", enabled: "1", delayDays: "10", askForMedia: "0" });
    expect(res).toMatchObject({ ok: true, data: { orderAccess: true, tools: ["shopify_flow"], setting: { enabled: true, delayDays: 10, askForMedia: false } } });
  });

  it("sends a test to the store's own email", async () => {
    connect("klaviyo");
    const res = await post({ intent: "test" });
    expect(res).toMatchObject({ ok: true, message: "Test sent to owner@shop.example.com" });
    expect(klaviyo.mock.calls[0][1]).toMatchObject({ email: "owner@shop.example.com", properties: { order_name: "#TEST", product_names: "Classic tee" } });
  });
});

describe("review coupon: photo/video only", () => {
  const submit = (body) => api.action({
    request: new Request(`https://app.example.com/api/review?shop=${SHOP}`, {
      method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 200)}` },
      body: JSON.stringify({ productId: "111", rating: 3, comment: "It is fine overall.", customer: "Ana", email: "ana@example.com", ...body }),
    }),
  });

  it("gives the code only for the first review with a photo or video, at any rating", async () => {
    fakeDb.reviewCoupon._seed([{ id: 1, shop: SHOP, enabled: true, code: "PHOTO15", message: "Thanks!", mediaOnly: true }]);
    expect((await (await submit({})).json()).coupon).toBeNull();
    const withPhoto = await (await submit({ rating: 1, mediaUrl: "/uploads/123-a.jpg" })).json();
    expect(withPhoto.coupon).toEqual({ code: "PHOTO15", message: "Thanks!" });
    expect((await (await submit({ mediaUrl: "/uploads/124-b.jpg" })).json()).coupon).toBeNull();
  });

  it("keeps the old behaviour when the option is off", async () => {
    fakeDb.reviewCoupon._seed([{ id: 1, shop: SHOP, enabled: true, code: "THANKS10", message: "Thanks!", mediaOnly: false }]);
    expect((await (await submit({})).json()).coupon).toEqual({ code: "THANKS10", message: "Thanks!" });
    expect((await (await submit({ mediaUrl: "/uploads/125-c.jpg" })).json()).coupon).toBeNull();
  });
});

describe("GDPR webhooks clean up the new tables", () => {
  const hook = async (topic, payload) => {
    process.env.SHOPIFY_API_SECRET = "test-secret";
    const { createHmac } = await import("crypto");
    const body = JSON.stringify(payload);
    const hmac = createHmac("sha256", "test-secret").update(body, "utf8").digest("base64");
    const webhooks = await import("../../routes/webhooks");
    return webhooks.action({ request: new Request("https://app.example.com/webhooks", {
      method: "POST", body, headers: { "x-shopify-hmac-sha256": hmac, "x-shopify-topic": topic, "x-shopify-shop-domain": SHOP },
    }) });
  };
  const OTHER = "other.myshopify.com";

  it("customers/redact removes that customer's review requests only", async () => {
    fakeDb.reviewRequest._seed([
      { id: 1, shop: SHOP, email: "ana@example.com", orderId: "o1" },
      { id: 2, shop: SHOP, email: "ben@example.com", orderId: "o2" },
      { id: 3, shop: OTHER, email: "ana@example.com", orderId: "o3" },
    ]);
    expect((await hook("customers/redact", { customer: { id: 5, email: "Ana@Example.com" } })).status).toBe(200);
    expect(fakeDb.reviewRequest._rows().map((r) => r.id)).toEqual([2, 3]);
  });

  it("shop/redact removes the shop's rows in every new table, and its store links", async () => {
    const both = (model, extra = {}) => fakeDb[model]._seed([{ id: 1, shop: SHOP, ...extra }, { id: 2, shop: OTHER, ...extra }]);
    for (const m of ["aiTopicReport", "widgetStat", "widgetSpeed", "widgetAbTest", "storeLinkCode", "reviewRequestSetting", "reviewRequest", "reviewCoupon"]) both(m);
    fakeDb.storeLink._seed([
      { id: 1, sourceShop: SHOP, targetShop: OTHER }, { id: 2, sourceShop: OTHER, targetShop: SHOP }, { id: 3, sourceShop: OTHER, targetShop: "third.myshopify.com" },
    ]);
    fakeDb.syncedReview._seed([{ id: 1, linkId: 1 }, { id: 2, linkId: 2 }, { id: 3, linkId: 3 }]);
    expect((await hook("shop/redact", { shop_domain: SHOP })).status).toBe(200);
    for (const m of ["aiTopicReport", "widgetStat", "widgetSpeed", "widgetAbTest", "storeLinkCode", "reviewRequestSetting", "reviewRequest", "reviewCoupon"]) {
      expect(fakeDb[m]._rows().map((r) => r.shop), m).toEqual([OTHER]);
    }
    expect(fakeDb.storeLink._rows().map((l) => l.id)).toEqual([3]);
    expect(fakeDb.syncedReview._rows().map((l) => l.linkId)).toEqual([3]);
  });
});

describe("verified purchase (signed order token in the review link)", () => {
  const vr = () => import("../verifiedReview.server");
  const submit = (body) => api.action({
    request: new Request(`https://app.example.com/api/review?shop=${SHOP}`, {
      method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.1.0.${Math.floor(Math.random() * 200)}` },
      body: JSON.stringify({ productId: "111", rating: 5, comment: "Love it, works great.", customer: "Ana", email: "ana@example.com", ...body }),
    }),
  });
  const lastReview = () => fakeDb.review._rows().at(-1);

  beforeEach(() => {
    process.env.SHOPIFY_API_SECRET = "test-secret";
    fakeDb.reviewRequest._seed([{ shop: SHOP, orderId: "gid://shopify/Order/9", orderName: "#1009", email: "ana@example.com", products: [{ productId: "111", title: "Tee", url: "https://shop.example.com/products/tee?tr_write=1" }], fulfilledAt: at(1), sendAfter: at(8) }]);
  });

  it("only a token signed for this shop and order is accepted", async () => {
    const { orderToken, orderIdFromToken } = await vr();
    const token = orderToken(SHOP, "gid://shopify/Order/9");
    expect(orderIdFromToken(SHOP, token)).toBe("gid://shopify/Order/9");
    expect(orderIdFromToken("other.myshopify.com", token)).toBeNull();
    expect(orderIdFromToken(SHOP, token.slice(0, -1) + (token.endsWith("A") ? "B" : "A"))).toBeNull();
    expect(orderIdFromToken(SHOP, "garbage")).toBeNull();
    expect(orderToken(SHOP, "test")).toBeNull(); // "Send a test" emails never verify
  });

  it("review request links carry the token", async () => {
    const event = rr.requestEvent(fakeDb.reviewRequest._rows()[0], { askForMedia: true, reward: "" });
    expect(event.properties.review_url).toMatch(/[?&]tr_write=1&tr_rq=/);
    expect(event.flowPayload["review link"]).toBe(event.properties.review_url);
  });

  it("a review from the link for a product in that order is verified; others are not", async () => {
    const { orderToken } = await vr();
    const token = orderToken(SHOP, "gid://shopify/Order/9");
    await submit({ orderToken: token });
    expect(lastReview().isVerified).toBe(true);
    await submit({});
    expect(lastReview().isVerified).toBe(false);
    await submit({ orderToken: token, productId: "222" }); // not in that order
    expect(lastReview().isVerified).toBe(false);
    await submit({ orderToken: orderToken("other.myshopify.com", "gid://shopify/Order/9") });
    expect(lastReview().isVerified).toBe(false);
  });
});
