/* eslint-env node */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createFakeDb } from "./fakeDb";

const fakeDb = createFakeDb();
const SHOP = "demo.myshopify.com";
const access = { value: true };
const graphql = vi.fn(async () => new Response(JSON.stringify({ data: { product: { title: "Classic Tee" } } })));

vi.mock("../../db.server", () => ({ default: fakeDb }));
vi.mock("../../shopify.server", () => ({
  authenticate: { admin: vi.fn(async () => ({ session: { shop: SHOP }, admin: { graphql } })) },
}));
vi.mock("../planGuard.server", () => ({ hasAdvancedAccess: vi.fn(async () => access.value) }));
vi.mock("../events.server", () => ({ notifyIntegrations: vi.fn(async () => {}) }));
vi.mock("../appSettings.server", () => ({ APP_SETTINGS: { promos: {} }, isSettingOn: vi.fn(async () => false) }));

const detail = await import("../../routes/app.reviews.$id");
const dashboard = await import("../../routes/app._index");
const ai = await import("../ai.server");

const post = (url, fields) => {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  return new Request(`https://app.example.com${url}`, { method: "POST", body });
};
const events = (reviewId) => fakeDb.reviewEvent._rows().filter((e) => e.reviewId === reviewId).map((e) => e.action);

beforeEach(() => {
  fakeDb._reset();
  access.value = true;
  fakeDb.integration._seed([{ shop: SHOP, provider: "anthropic", apiKey: "merchant-key", connected: true, lastCheckedAt: new Date() }]);
  fakeDb.store._seed([{ id: 1, shop: SHOP }, { id: 2, shop: "other.myshopify.com" }]);
  fakeDb.product._seed([{ id: 10, storeId: 1, shopifyProductId: "555" }]);
  fakeDb.review._seed([
    { id: 1, storeId: 1, productId: 10, customer: "Ann", email: "ann@x.com", rating: 2, comment: "Too small", status: "pending" },
    { id: 2, storeId: 1, customer: "Bob", rating: 5, comment: "Great", status: "pending", source: "imported" },
    { id: 3, storeId: 2, customer: "Eve", rating: 5, comment: "Other store's review", status: "pending" },
  ]);
  fakeDb.review._rows()[0].product = { shopifyProductId: "555" };
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  ai.setAiClientForTests(null);
  vi.restoreAllMocks();
});

describe("review detail page", () => {
  it("loads the review with product, signals and history", async () => {
    const data = await detail.loader({ request: new Request("https://app.example.com/app/reviews/1"), params: { id: "1" } });
    expect(data.review).toMatchObject({ id: 1, customer: "Ann", rating: 2, comment: "Too small" });
    expect(data.productTitle).toBe("Classic Tee");
    expect(data.productId).toBe("555");
    expect(data.signals.possibleSpam).toBe(false);
    expect(data.events).toEqual([]);
    expect(data.aiEnabled).toBe(true);
  });

  it("never opens another store's review", async () => {
    const res = await detail.loader({ request: new Request("https://app.example.com/app/reviews/3"), params: { id: "3" } }).catch((r) => r);
    expect(res).toBeInstanceOf(Response);
    expect(res.status).toBe(404);
    const act = await detail.action({ request: post("/app/reviews/3", { intent: "approve" }), params: { id: "3" } }).catch((r) => r);
    expect(act.status).toBe(404);
    expect(fakeDb.review._rows().find((r) => r.id === 3).status).toBe("pending");
  });

  it("publishes and hides with a reason, and logs both", async () => {
    let res = await detail.action({ request: post("/app/reviews/1", { intent: "approve" }), params: { id: "1" } });
    expect(res).toEqual({ ok: true, message: "Review published" });
    res = await detail.action({ request: post("/app/reviews/1", { intent: "reject", hideReason: "spam" }), params: { id: "1" } });
    expect(res).toEqual({ ok: true, message: "Review hidden" });
    expect(fakeDb.review._rows()[0]).toMatchObject({ status: "rejected", hideReason: "spam" });
    expect(events(1)).toEqual(["approved", "rejected"]);
    expect(fakeDb.reviewEvent._rows()[1].note).toBe("spam");

    res = await detail.action({ request: post("/app/reviews/1", { intent: "reject", hideReason: "<script>" }), params: { id: "1" } });
    expect(res.ok).toBe(false);
  });

  it("saves a reply, keeps the old one in history and notes an AI start", async () => {
    await detail.action({ request: post("/app/reviews/1", { intent: "save_reply", reply: "Sorry!", fromAi: "0" }), params: { id: "1" } });
    const res = await detail.action({ request: post("/app/reviews/1", { intent: "save_reply", reply: "We are sorry, please contact us.", fromAi: "1" }), params: { id: "1" } });
    expect(res).toEqual({ ok: true, message: "Reply saved" });
    const log = fakeDb.reviewEvent._rows();
    expect(log.map((e) => e.action)).toEqual(["replied", "replied"]);
    expect(log[1]).toMatchObject({ before: "Sorry!", after: "We are sorry, please contact us.", note: "Started from an AI draft" });

    await detail.action({ request: post("/app/reviews/1", { intent: "save_reply", reply: "  " }), params: { id: "1" } });
    expect(fakeDb.review._rows()[0]).toMatchObject({ reply: null, repliedAt: null });
    expect(events(1).at(-1)).toBe("reply_removed");
  });

  it("drafts a reply with AI on the Advanced plan only", async () => {
    const create = vi.fn(async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: "Sorry it was small, Ann." }] }));
    ai.setAiClientForTests({ beta: { messages: { create } } });
    const res = await detail.action({ request: post("/app/reviews/1", { intent: "ai_draft" }), params: { id: "1" } });
    expect(res).toEqual({ ok: true, draft: "Sorry it was small, Ann." });
    expect(create.mock.calls[0][0].messages[0].content).toContain("Product: Classic Tee");
    expect(fakeDb.review._rows()[0].reply).toBeNull(); // a draft is not saved

    access.value = false;
    const locked = await detail.action({ request: post("/app/reviews/1", { intent: "ai_draft" }), params: { id: "1" } });
    expect(locked).toMatchObject({ ok: false, message: expect.stringMatching(/Advanced plan/) });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("returns AI errors as a message", async () => {
    ai.setAiClientForTests({ beta: { messages: { create: async () => ({ stop_reason: "refusal", content: [] }) } } });
    const res = await detail.action({ request: post("/app/reviews/1", { intent: "translate", target: "es" }), params: { id: "1" } });
    expect(res).toMatchObject({ ok: false, message: expect.stringMatching(/could not write/) });
  });

  it("shows the original customer text after an edit", async () => {
    await dashboard.action({ request: post("/app", { actionType: "edit", id: "1", comment: "Runs small" }) });
    await dashboard.action({ request: post("/app", { actionType: "edit", id: "1", comment: "Runs a bit small" }) });
    const data = await detail.loader({ request: new Request("https://app.example.com/app/reviews/1"), params: { id: "1" } });
    expect(data.review.comment).toBe("Runs a bit small");
    expect(data.originalComment).toBe("Too small");
    expect(data.events.map((e) => e.action)).toEqual(["edited", "edited"]);
  });

  it("flags duplicates and bursts from one email", async () => {
    const t = new Date();
    fakeDb.review._seed([
      ...fakeDb.review._rows(),
      ...[4, 5, 6].map((id) => ({ id, storeId: 1, customer: "Spam", email: "s@x.com", rating: 5, comment: "Best product ever buy now", status: "pending", createdAt: t })),
    ]);
    const data = await detail.loader({ request: new Request("https://app.example.com/app/reviews/4"), params: { id: "4" } });
    expect(data.signals.possibleSpam).toBe(true);
    expect(data.signals.reasons).toEqual(expect.arrayContaining(["Same text as 2 other reviews", "3 reviews from this email in 24 hours"]));
  });
});

describe("dashboard actions log the moderation history", () => {
  it("logs approve, reject, reply and tags, but not unchanged values", async () => {
    await dashboard.action({ request: post("/app", { actionType: "approve", id: "1" }) });
    await dashboard.action({ request: post("/app", { actionType: "reject", id: "1", hideReason: "fake" }) });
    await dashboard.action({ request: post("/app", { actionType: "reply", id: "1", reply: "Thanks" }) });
    await dashboard.action({ request: post("/app", { actionType: "reply", id: "1", reply: "Thanks" }) }); // same text
    await dashboard.action({ request: post("/app", { actionType: "tag", id: "1", tags: "Home" }) });
    expect(events(1)).toEqual(["approved", "rejected", "replied", "tagged"]);
  });

  it("does not log or change another store's review", async () => {
    await dashboard.action({ request: post("/app", { actionType: "approve", id: "3" }) });
    expect(events(3)).toEqual([]);
    expect(fakeDb.review._rows().find((r) => r.id === 3).status).toBe("pending");
  });

  it("bulk actions log every review they change", async () => {
    const res = await dashboard.action({ request: post("/app", { actionType: "bulk", bulkAction: "approve", ids: JSON.stringify([1, 2, 3]) }) });
    expect(res.ok).toBe(true);
    expect(events(1)).toEqual(["approved"]);
    expect(events(2)).toEqual(["approved"]);
    expect(events(3)).toEqual([]); // other store
    expect(fakeDb.reviewEvent._rows()[0].note).toBe("Bulk action");
  });

  it("'all pages' bulk actions respect the filters", async () => {
    const res = await dashboard.action({
      request: post("/app", { actionType: "bulkAll", bulkAction: "reject", filterTab: "all", filterSearch: "", filters: JSON.stringify({ source: "imported" }) }),
    });
    expect(res).toEqual({ ok: true, message: "1 review rejected" });
    const byId = Object.fromEntries(fakeDb.review._rows().map((r) => [r.id, r.status]));
    expect(byId).toEqual({ 1: "pending", 2: "rejected", 3: "pending" });
    expect(events(2)).toEqual(["rejected"]);
  });

  it("ignores broken filter JSON instead of failing", async () => {
    const res = await dashboard.action({
      request: post("/app", { actionType: "bulkAll", bulkAction: "approve", filterTab: "pending", filterSearch: "", filters: "{oops" }),
    });
    expect(res.message).toBe("2 reviews approved");
  });

  it("moderation still works when the history table is missing", async () => {
    fakeDb._flags.reviewEventMissing = true;
    const res = await dashboard.action({ request: post("/app", { actionType: "approve", id: "1" }) });
    expect(res.ok).toBe(true);
    expect(fakeDb.review._rows()[0].status).toBe("approved");
  });
});

describe("dashboard loader", () => {
  const load = (query = "") => dashboard.loader({ request: new Request(`https://app.example.com/app${query}`) });

  it("returns metrics, setup facts, filters and spam flags", async () => {
    fakeDb.review._seed([
      ...fakeDb.review._rows(),
      { id: 7, storeId: 1, customer: "Bot", rating: 5, comment: "Visit www.cheap-stuff.xyz now", status: "pending" },
    ]);
    const data = await load("?rating=5&range=7");
    expect(data.filters).toEqual({ rating: "5" });
    expect(data.total).toBe(2); // Bob and Bot (Ann is 2 stars, Eve is another store)
    const listed = data.grouped.flatMap((g) => g.reviews);
    expect(listed.map((r) => r.customer).sort()).toEqual(["Bob", "Bot"]);
    expect(listed.find((r) => r.customer === "Bot").possibleSpam).toBe(true);
    expect(listed.find((r) => r.customer === "Bob").possibleSpam).toBe(false);
    expect(data.metrics.range).toBe(7);
    expect(data.metrics.current.collected).toBe(3);
    expect(data.setupFacts).toEqual({ hasReviews: true, hasReply: false, customized: false });
    expect(data.allCount).toBe(3); // tab counts are not filtered
  });

  it("search also matches product names from Shopify", async () => {
    graphql.mockImplementation(async (query) => {
      if (String(query).includes("products(first: 50")) {
        return new Response(JSON.stringify({ data: { products: { nodes: [{ id: "gid://shopify/Product/555" }] } } }));
      }
      return new Response(JSON.stringify({ data: { product: { title: "Classic Tee", featuredImage: null } } }));
    });
    const data = await load("?search=classic");
    expect(data.searchProductIds).toEqual([10]);
    expect(data.grouped.flatMap((g) => g.reviews).map((r) => r.customer)).toEqual(["Ann"]);
    const [, opts] = graphql.mock.calls.find(([q]) => String(q).includes("products(first: 50"));
    expect(opts.variables.q).toBe("title:*classic*");
  });
});
