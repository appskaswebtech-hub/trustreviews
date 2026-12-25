/* eslint-env node */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createFakeDb } from "./fakeDb";

const fakeDb = createFakeDb();
const proxyShop = { value: "demo.myshopify.com" };
vi.mock("../../db.server", () => ({ default: fakeDb }));
vi.mock("../../shopify.server", () => ({
  authenticate: { public: { appProxy: vi.fn(async () => ({ session: proxyShop.value ? { shop: proxyShop.value } : null })) } },
}));

const route = await import("../../routes/api.review");
const send = (body, ip = "1.2.3.4") => route.action({
  request: new Request("https://app.example.com/api/review?shop=demo.myshopify.com", {
    method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(body),
  }),
});

beforeEach(() => fakeDb._reset());

describe("POST /apps/review type=track", () => {
  it("saves the counts for the signed shop", async () => {
    const res = await send({ type: "track", events: [["product_reviews", "v"], ["product_reviews", "c"]] });
    expect(await res.json()).toEqual({ success: true });
    expect(fakeDb.widgetStat._rows()).toEqual([expect.objectContaining({ shop: "demo.myshopify.com", widgetKey: "product_reviews", views: 1, clicks: 1 })]);
  });

  it("saves speed samples", async () => {
    const res = await send({ type: "speed", api: [250, 1200], files: 1, bytes: 30000, ms: 90 });
    expect(await res.json()).toEqual({ success: true });
    expect(fakeDb.widgetSpeed._rows()).toEqual([expect.objectContaining({ shop: "demo.myshopify.com", samples: 1, apiCount: 2, apiSlow: 1 })]);
  });

  it("stops counting a flood from one visitor, without errors", async () => {
    for (let i = 0; i < 320; i++) {
      const res = await send({ type: "track", events: [["review_wall", "v"]] }, "9.9.9.9");
      expect(res.status).toBe(200);
    }
    expect(fakeDb.widgetStat._rows()[0].views).toBe(300);
  });
});
