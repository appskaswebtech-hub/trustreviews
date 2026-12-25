/* eslint-env node */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createFakeDb } from "./fakeDb";

const fakeDb = createFakeDb();
const SHOP = "demo.myshopify.com";
const hook = { topic: "APP_SUBSCRIPTIONS_UPDATE", payload: null };

vi.mock("../../db.server", () => ({ default: fakeDb }));
vi.mock("../../shopify.server", () => ({
  authenticate: {
    webhook: vi.fn(async () => ({ topic: hook.topic, shop: SHOP, payload: hook.payload })),
    admin: vi.fn(async () => ({ session: { shop: SHOP }, admin: { graphql: vi.fn() } })),
  },
}));
vi.mock("../../billing.server", async (orig) => ({
  ...(await orig()),
  isDevStore: vi.fn(async () => false),
  createSubscription: vi.fn(async () => ({ confirmationUrl: "https://shopify/confirm", subscriptionId: "gid://shopify/AppSubscription/NEW" })),
  cancelSubscription: vi.fn(async () => {}),
}));

const webhook = await import("../../routes/app.billing.webhook");
const billing = await import("../../routes/app.billing");

const send = (status, id) => {
  hook.payload = { app_subscription: { status, admin_graphql_api_id: id } };
  return webhook.action({ request: new Request("https://app.example.com/app/billing/webhook", { method: "POST" }) });
};
const plan = () => fakeDb.shopPlan._rows().find((r) => r.shop === SHOP);
const A = "gid://shopify/AppSubscription/A";
const B = "gid://shopify/AppSubscription/B";

beforeEach(() => {
  fakeDb._reset();
  hook.topic = "APP_SUBSCRIPTIONS_UPDATE";
  process.env.SHOPIFY_APP_URL = "https://app.example.com";
  process.env.SHOPIFY_API_KEY = "key";
});

describe("billing webhook", () => {
  it("turns Advanced on when a subscription becomes active", async () => {
    await send("ACTIVE", A);
    expect(plan()).toMatchObject({ plan: "advanced", status: "active", subscriptionId: A });
  });

  it("downgrades when the store's own subscription is cancelled, expired or frozen", async () => {
    for (const [status, expected] of [["CANCELLED", "cancelled"], ["EXPIRED", "expired"], ["FROZEN", "expired"]]) {
      fakeDb._reset();
      await send("ACTIVE", A);
      await send(status, A);
      expect(plan()).toMatchObject({ plan: "free", subscriptionId: null, status: expected });
    }
  });

  it("does not downgrade a paying store when another subscription is declined or cancelled", async () => {
    await send("ACTIVE", A);
    await send("DECLINED", B); // a second upgrade the merchant didn't approve
    expect(plan()).toMatchObject({ plan: "advanced", status: "active", subscriptionId: A });
    await send("CANCELLED", B);
    expect(plan()).toMatchObject({ plan: "advanced", status: "active", subscriptionId: A });
  });

  it("keeps the new plan when the replaced subscription's cancel arrives late", async () => {
    await send("ACTIVE", A);
    await send("ACTIVE", B); // plan replaced: B is now current
    await send("CANCELLED", A); // Shopify cancels the old one, event arrives after B's
    expect(plan()).toMatchObject({ plan: "advanced", status: "active", subscriptionId: B });
  });

  it("ignores pending events and other topics", async () => {
    await send("ACTIVE", A);
    await send("PENDING", B);
    expect(plan()).toMatchObject({ plan: "advanced", subscriptionId: A });
    hook.topic = "APP_UNINSTALLED";
    await send("CANCELLED", A);
    expect(plan()).toMatchObject({ plan: "advanced", subscriptionId: A });
  });

  it("still downgrades a store with no recorded subscription id", async () => {
    fakeDb.shopPlan._seed([{ shop: SHOP, plan: "advanced", status: "active", subscriptionId: null }]);
    await send("CANCELLED", A);
    expect(plan()).toMatchObject({ plan: "free", status: "cancelled" });
  });
});

describe("upgrade action", () => {
  const subscribe = () => {
    const body = new FormData();
    body.set("actionType", "subscribe");
    return billing.action({ request: new Request("https://app.example.com/app/billing", { method: "POST", body }) });
  };

  it("records a Free store's new charge as pending", async () => {
    const res = await subscribe();
    expect(res.confirmationUrl).toBe("https://shopify/confirm");
    expect(plan()).toMatchObject({ plan: "free", status: "pending", subscriptionId: "gid://shopify/AppSubscription/NEW" });
  });

  it("leaves a paying store's active plan alone while a new charge waits for approval", async () => {
    fakeDb.shopPlan._seed([{ shop: SHOP, plan: "advanced", status: "active", subscriptionId: A }]);
    await subscribe();
    expect(plan()).toMatchObject({ plan: "advanced", status: "active", subscriptionId: A });
  });
});
