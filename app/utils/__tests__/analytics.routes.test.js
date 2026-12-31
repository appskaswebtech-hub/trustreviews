/* eslint-env node */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createFakeDb } from "./fakeDb";

const fakeDb = createFakeDb();
const shop = { value: "demo.myshopify.com" };
const graphql = vi.fn();
const access = { value: true };

vi.mock("../../db.server", () => ({ default: fakeDb }));
vi.mock("../../shopify.server", () => ({
  authenticate: { admin: vi.fn(async () => ({ session: { shop: shop.value }, admin: { graphql } })) },
}));

vi.mock("../planGuard.server", () => ({ hasAdvancedAccess: vi.fn(async () => access.value) }));

const route = await import("../../routes/app.analytics");
const load = (qs = "") => route.loader({ request: new Request(`https://app.example.com/app/analytics${qs}`) });
const daysAgo = (n) => new Date(Date.now() - n * 86400000);

beforeEach(() => {
  fakeDb._reset();
  shop.value = "demo.myshopify.com";
  access.value = true;
  graphql.mockReset();
  graphql.mockImplementation(async () => new Response(JSON.stringify({
    data: { nodes: [{ id: "gid://shopify/Product/111", title: "Classic Tee" }, null] },
  })));
  fakeDb.store._seed([{ id: 1, shop: "demo.myshopify.com" }]);
  fakeDb.product._seed([
    { id: 10, storeId: 1, shopifyProductId: "111" },
    { id: 11, storeId: 1, shopifyProductId: "222" }, // deleted from Shopify: no node comes back
  ]);
  fakeDb.review._seed([
    { storeId: 1, productId: 10, rating: 5, status: "approved", createdAt: daysAgo(1) },
    { storeId: 1, productId: 10, rating: 4, status: "approved", createdAt: daysAgo(2) },
    { storeId: 1, productId: 11, rating: 1, status: "approved", createdAt: daysAgo(3) },
    { storeId: 1, productId: 10, rating: 3, status: "approved", createdAt: daysAgo(200) },
  ]);
});

describe("analytics loader", () => {
  it("is Advanced-only: a Free store gets only the free overview and no Shopify calls", async () => {
    access.value = false;
    const data = await load("?product=10");
    expect(data.isPro).toBe(false);
    expect(Object.keys(data).sort()).toEqual(["isPro", "metrics", "summary"]);
    expect(data.metrics.range).toBe(30);
    expect(data.summary.approvedCount).toBeGreaterThanOrEqual(0);
    expect(data.analytics).toBeUndefined();
    expect(graphql).not.toHaveBeenCalled();
  });

  it("returns the period's analytics with product titles from one Shopify request", async () => {
    const { analytics, isPro } = await load();
    expect(isPro).toBe(true);
    expect(analytics.range).toBe(30);
    expect(analytics.current.collected).toBe(3);
    expect(analytics.topProducts.map((p) => [p.title, p.count])).toEqual([
      ["Classic Tee", 2],
      ["Product no longer in your store", 1],
    ]);
    expect(graphql).toHaveBeenCalledTimes(1);
    expect(graphql.mock.calls[0][1].variables.ids).toEqual(["gid://shopify/Product/111", "gid://shopify/Product/222"]);
  });

  it("accepts a 12-month range and ignores unknown ones", async () => {
    expect((await load("?range=365")).analytics).toMatchObject({ range: 365, bucketDays: 7 });
    expect((await load("?range=365")).analytics.current.collected).toBe(4);
    expect((await load("?range=12")).analytics.range).toBe(30);
  });

  it("lists reviewed products for the filter, by name", async () => {
    const { products, filters } = await load();
    expect(filters).toEqual({});
    expect(products).toEqual([
      { value: "10", label: "Classic Tee" },
      { value: "11", label: "Product no longer in your store" },
    ]);
  });

  it("applies the product, rating and source filters to every figure", async () => {
    let { analytics, filters } = await load("?product=10");
    expect(filters).toEqual({ product: "10" });
    expect(analytics.current.collected).toBe(2);
    expect(analytics.ratings).toEqual({ 5: 1, 4: 1, 3: 0, 2: 0, 1: 0 });

    ({ analytics } = await load("?rating=low"));
    expect(analytics.current.collected).toBe(1); // only the 1-star review
    expect(analytics.series.reduce((s, d) => s + d.count, 0)).toBe(1);

    ({ analytics } = await load("?source=imported"));
    expect(analytics.current.collected).toBe(0);

    ({ analytics, filters } = await load("?product=abc&rating=9&source=evil&media=with"));
    expect(filters).toEqual({ media: "with" }); // bad values are ignored
    expect(analytics.current.collected).toBe(0); // no review has media
  });

  it("never shows another store's reviews through the product filter", async () => {
    fakeDb.review._seed([{ storeId: 2, productId: 99, rating: 1, status: "approved", createdAt: daysAgo(1) }]);
    const { analytics } = await load("?product=99");
    expect(analytics.current.collected).toBe(0);
  });

  it("still loads when Shopify fails or the store has no reviews", async () => {
    graphql.mockImplementation(async () => { throw new Error("network"); });
    const { analytics } = await load();
    expect(analytics.topProducts.map((p) => p.title)).toEqual(["Product title unavailable", "Product title unavailable"]);

    shop.value = "new.myshopify.com"; // no Store row yet
    graphql.mockClear();
    const empty = (await load()).analytics;
    expect(empty.current.collected).toBe(0);
    expect(empty.topProducts).toEqual([]);
    expect(graphql).not.toHaveBeenCalled();
  });
});
