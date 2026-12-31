/* eslint-env node */
// Home page of the admin redesign (December 2026): numbers, "needs your
// attention" counts and the auto-publish switch.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createFakeDb } from "./fakeDb";

const fakeDb = createFakeDb();
const SHOP = "demo.myshopify.com";

vi.mock("../../db.server", () => ({ default: fakeDb }));
vi.mock("../../shopify.server", () => ({
  authenticate: { admin: vi.fn(async () => ({ session: { shop: SHOP }, admin: { graphql: vi.fn() } })) },
}));
vi.mock("../productRatings.server", () => ({ backfillOnce: vi.fn() }));

const home = await import("../../routes/app._index");
const load = () => home.loader({ request: new Request("https://app.example.com/app") });

beforeEach(() => {
  fakeDb._reset();
  fakeDb.store._seed([{ id: 1, shop: SHOP, autoPublish: false }, { id: 2, shop: "other.myshopify.com" }]);
  fakeDb.review._seed([
    { id: 1, storeId: 1, customer: "Ann", rating: 2, status: "approved", reply: null },
    { id: 2, storeId: 1, customer: "Bob", rating: 3, status: "approved", reply: "Thanks" },
    { id: 3, storeId: 1, customer: "Cy", rating: 5, status: "approved", reply: null },
    { id: 4, storeId: 1, customer: "Di", rating: 1, status: "pending", reply: null },
    { id: 5, storeId: 2, customer: "Eve", rating: 1, status: "approved", reply: null },
  ]);
});

describe("home loader", () => {
  it("counts this store's reviews, waiting ones and low ratings without a reply", async () => {
    const data = await load();
    expect(data.allCount).toBe(4);
    expect(data.pendingCount).toBe(1);
    expect(data.lowNoReply).toBe(1); // Ann (Bob has a reply, Di is not published, Eve is another store)
    expect(data.avgRating).toBeCloseTo((2 + 3 + 5) / 3);
    expect(data.autoPublish).toBe(false);
  });

  it("works for a store with no row yet", async () => {
    fakeDb.store._seed([]);
    const data = await load();
    expect(data).toMatchObject({ allCount: 0, pendingCount: 0, lowNoReply: 0, avgRating: 0, autoPublish: false });
  });
});

describe("home action", () => {
  it("turns auto-publish on", async () => {
    const body = new FormData();
    body.set("actionType", "toggleAutoPublish");
    body.set("autoPublish", "true");
    const res = await home.action({ request: new Request("https://app.example.com/app", { method: "POST", body }) });
    expect(res.ok).toBe(true);
    expect(fakeDb.store._rows().find((s) => s.shop === SHOP).autoPublish).toBe(true);
  });
});
