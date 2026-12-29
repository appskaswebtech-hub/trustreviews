import { describe, test, expect, vi, beforeEach } from "vitest";

const state = { store: { id: 1 }, products: [], stats: [] };
vi.mock("../../db.server", () => ({
  default: {
    store: { findUnique: async () => state.store },
    product: { findMany: async ({ where }) => state.products.filter((p) => !where.id || where.id.in.includes(p.id)) },
    review: {
      groupBy: async () => state.stats,
      findMany: async () => [{ productId: 3 }, { productId: null }, { productId: 4 }],
    },
  },
}));
vi.mock("../../shopify.server", () => ({ unauthenticated: { admin: async () => { throw new Error("not used"); } } }));

const { syncProductRatings, ratingMetafields, productGid, productIdsOf } = await import("../productRatings.server.js");

function fakeAdmin({ failOwner } = {}) {
  const calls = [];
  return {
    calls,
    graphql: async (query, { variables }) => {
      calls.push({ query, variables });
      let data = {};
      if (query.includes("metafieldsSet")) {
        const bad = failOwner && variables.metafields.some((m) => m.ownerId === failOwner);
        data = { metafieldsSet: { userErrors: bad ? [{ field: ["ownerId"], message: "Owner does not exist", code: "INVALID" }] : [] } };
      } else if (query.includes("metafieldsDelete")) data = { metafieldsDelete: { userErrors: [] } };
      else data = { standardMetafieldDefinitionEnable: { createdDefinition: { id: "x" }, userErrors: [] } };
      return { json: async () => ({ data }) };
    },
  };
}

beforeEach(() => {
  state.products = [];
  state.stats = [];
});

describe("product rating metafields", () => {
  test("standard metafield shapes", () => {
    const [rating, count] = ratingMetafields("gid://shopify/Product/9", 4.666, 3);
    expect(rating).toEqual({ ownerId: "gid://shopify/Product/9", namespace: "reviews", key: "rating", type: "rating", value: '{"value":"4.7","scale_min":"1.0","scale_max":"5.0"}' });
    expect(count).toEqual({ ownerId: "gid://shopify/Product/9", namespace: "reviews", key: "rating_count", type: "number_integer", value: "3" });
    expect(productGid("123")).toBe("gid://shopify/Product/123");
    expect(productGid("gid://shopify/Product/5")).toBe("gid://shopify/Product/5");
  });

  test("sets ratings for reviewed products and clears products with none", async () => {
    state.products = [{ id: 1, shopifyProductId: "111" }, { id: 2, shopifyProductId: "222" }];
    state.stats = [{ productId: 1, _avg: { rating: 4.5 }, _count: { rating: 12 } }];
    const admin = fakeAdmin();
    const res = await syncProductRatings("a.myshopify.com", null, { admin });
    expect(res).toEqual({ updated: 1, cleared: 1, failed: 0 });
    const set = admin.calls.find((c) => c.query.includes("metafieldsSet"));
    expect(set.variables.metafields.map((m) => [m.ownerId, m.key, m.value])).toEqual([
      ["gid://shopify/Product/111", "rating", '{"value":"4.5","scale_min":"1.0","scale_max":"5.0"}'],
      ["gid://shopify/Product/111", "rating_count", "12"],
    ]);
    const del = admin.calls.find((c) => c.query.includes("metafieldsDelete"));
    expect(del.variables.metafields).toEqual([
      { ownerId: "gid://shopify/Product/222", namespace: "reviews", key: "rating" },
      { ownerId: "gid://shopify/Product/222", namespace: "reviews", key: "rating_count" },
    ]);
  });

  test("a deleted product doesn't stop the others", async () => {
    state.products = [{ id: 1, shopifyProductId: "111" }, { id: 2, shopifyProductId: "222" }];
    state.stats = [
      { productId: 1, _avg: { rating: 5 }, _count: { rating: 2 } },
      { productId: 2, _avg: { rating: 3 }, _count: { rating: 1 } },
    ];
    const admin = fakeAdmin({ failOwner: "gid://shopify/Product/222" });
    const res = await syncProductRatings("b.myshopify.com", [1, 2], { admin });
    expect(res).toEqual({ updated: 1, cleared: 0, failed: 1 });
  });

  test("only the listed products, and nothing for an empty list", async () => {
    state.products = [{ id: 1, shopifyProductId: "111" }, { id: 2, shopifyProductId: "222" }];
    state.stats = [{ productId: 2, _avg: { rating: 4 }, _count: { rating: 1 } }];
    const admin = fakeAdmin();
    expect(await syncProductRatings("c.myshopify.com", [2], { admin })).toEqual({ updated: 1, cleared: 0, failed: 0 });
    expect(await syncProductRatings("c.myshopify.com", [], { admin: fakeAdmin() })).toEqual({ updated: 0, cleared: 0, failed: 0 });
  });

  test("missing write_products scope fails quietly", async () => {
    state.products = [{ id: 1, shopifyProductId: "111" }];
    state.stats = [{ productId: 1, _avg: { rating: 4 }, _count: { rating: 1 } }];
    const admin = { graphql: async () => ({ json: async () => ({ errors: [{ message: "Access denied for metafieldsSet field." }] }) }) };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await syncProductRatings("d.myshopify.com", null, { admin })).toEqual({ updated: 0, cleared: 0, failed: 1 });
    warn.mockRestore();
  });

  test("productIdsOf drops reviews with no product", async () => {
    expect(await productIdsOf({})).toEqual([3, 4]);
  });
});
