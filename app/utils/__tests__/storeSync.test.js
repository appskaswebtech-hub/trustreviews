/* eslint-env node */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createFakeDb } from "./fakeDb";

const fakeDb = createFakeDb();
const access = { value: true };
const reachable = { value: true };
const session = { shop: "b.myshopify.com" };

// Each store's products: numeric id -> handle.
const CATALOG = {
  "a.myshopify.com": { 111: "classic-tee", 112: "mug", 113: "only-in-a" },
  "b.myshopify.com": { 901: "classic-tee", 902: "mug", 903: "only-in-b" },
};
function fakeAdmin(shop) {
  return {
    graphql: vi.fn(async (query, { variables }) => {
      const cat = CATALOG[shop];
      let data;
      if (query.includes("nodes(ids")) {
        data = { nodes: variables.ids.map((gid) => { const id = gid.split("/").pop(); return cat[id] ? { id: gid, handle: cat[id] } : null; }) };
      } else {
        const wanted = [...variables.q.matchAll(/handle:'([^']+)'/g)].map((m) => m[1]);
        data = { products: { nodes: Object.entries(cat).filter(([, h]) => wanted.includes(h)).map(([id, handle]) => ({ id: `gid://shopify/Product/${id}`, handle })) } };
      }
      return new Response(JSON.stringify({ data }));
    }),
  };
}

vi.mock("../../db.server", () => ({ default: fakeDb }));
vi.mock("../../shopify.server", () => ({
  authenticate: { admin: vi.fn(async () => ({ session: { shop: session.shop }, admin: fakeAdmin(session.shop) })) },
  unauthenticated: { admin: vi.fn(async (shop) => { if (!reachable.value) throw new Error("no session"); return { admin: fakeAdmin(shop) }; }) },
}));
vi.mock("../planGuard.server", () => ({ hasAdvancedAccess: vi.fn(async () => access.value) }));

const sync = await import("../storeSync.server");
const route = await import("../../routes/app.store-sync");
const A = "a.myshopify.com";
const B = "b.myshopify.com";
const hasAccess = async () => access.value;
const day = (n) => new Date(Date.UTC(2026, 10, n));

beforeEach(() => {
  fakeDb._reset();
  access.value = true;
  reachable.value = true;
  session.shop = B;
  fakeDb.store._seed([{ id: 1, shop: A }, { id: 2, shop: B }]);
  fakeDb.product._seed([
    { id: 10, storeId: 1, shopifyProductId: "111" },
    { id: 11, storeId: 1, shopifyProductId: "112" },
    { id: 12, storeId: 1, shopifyProductId: "113" },
    { id: 20, storeId: 2, shopifyProductId: "903" },
  ]);
  fakeDb.review._seed([
    { id: 1, storeId: 1, productId: 10, rating: 5, comment: "Lovely tee", customer: "Asha", email: "asha@example.com", status: "approved", createdAt: day(1), mediaUrl: "/uploads/a.jpg", mediaType: "image" },
    { id: 2, storeId: 1, productId: 11, rating: 4, comment: "Good mug", customer: "Ben", status: "approved", createdAt: day(2), reply: "Thanks Ben!" },
    { id: 3, storeId: 1, productId: 12, rating: 5, comment: "Only sold in A", customer: "Cy", status: "approved", createdAt: day(3) },
    { id: 4, storeId: 1, productId: 10, rating: 1, comment: "Pending one", customer: "Di", status: "pending", createdAt: day(4) },
    { id: 5, storeId: 1, productId: 10, rating: 2, comment: "Hidden one", customer: "Ed", status: "rejected", createdAt: day(5) },
    { id: 6, storeId: 2, productId: 20, rating: 5, comment: "B's own review", customer: "Fay", status: "approved", createdAt: day(6) },
  ]);
});

async function link({ publish = true } = {}) {
  const { code } = await sync.createLinkCode(A);
  return sync.redeemLinkCode(B, code, { publish });
}
const bReviews = () => fakeDb.review._rows().filter((r) => r.storeId === 2 && r.id !== 6).sort((x, y) => x.createdAt - y.createdAt);

describe("linking with a code", () => {
  it("links once with a fresh code from the other store", async () => {
    const { code, expiresAt } = await sync.createLinkCode(A, { now: day(1) });
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
    expect(+expiresAt - +day(1)).toBe(sync.CODE_TTL_MS);
    await expect(sync.redeemLinkCode(A, code, { now: day(1) })).rejects.toThrow("from this store");
    const l = await sync.redeemLinkCode(B, code.toLowerCase().replace("-", " "), { now: day(1) });
    expect(l).toMatchObject({ sourceShop: A, targetShop: B, publish: true });
    await expect(sync.redeemLinkCode(B, code, { now: day(1) })).rejects.toThrow("wrong or has expired"); // used up
    await expect(sync.redeemLinkCode(B, "abc")).rejects.toThrow("10-character");
    const late = await sync.createLinkCode(A, { now: day(1) });
    await expect(sync.redeemLinkCode(B, late.code, { now: day(2) })).rejects.toThrow("expired");
    const again = await sync.createLinkCode(A);
    await expect(sync.redeemLinkCode(B, again.code)).rejects.toThrow("already copies");
  });
});

describe("syncing", () => {
  it("copies published reviews for products with the same handle, without emails", async () => {
    const l = await link();
    const r = await sync.syncStoreLink(l, { hasAccess });
    expect(r).toEqual({ copied: 2, updated: 0, hidden: 0, unmatched: 1, error: null });
    const copies = bReviews();
    expect(copies.map((c) => [c.comment, c.status, c.source, c.email])).toEqual([
      ["Lovely tee", "approved", "imported", null],
      ["Good mug", "approved", "imported", null],
    ]);
    expect(copies[0]).toMatchObject({ customer: "Asha", rating: 5, mediaUrl: "/uploads/a.jpg", createdAt: day(1) });
    expect(copies[1].reply).toBe("Thanks Ben!");
    const product = (id) => fakeDb.product._rows().find((p) => p.id === id);
    expect(product(copies[0].productId)).toMatchObject({ storeId: 2, shopifyProductId: "901" });
    expect(product(copies[1].productId)).toMatchObject({ storeId: 2, shopifyProductId: "902" });
    expect(fakeDb.storeLink._rows()[0].lastResult).toMatchObject({ copied: 2 });
  });

  it("can wait for approval instead of publishing", async () => {
    const l = await link({ publish: false });
    await sync.syncStoreLink(l, { hasAccess });
    expect(bReviews().map((c) => c.status)).toEqual(["pending", "pending"]);
  });

  it("re-syncs without duplicates: updates edits, hides removed ones, re-copies deleted copies", async () => {
    const l = await link();
    await sync.syncStoreLink(l, { hasAccess });
    expect(await sync.syncStoreLink(l, { hasAccess })).toMatchObject({ copied: 0, updated: 0, hidden: 0 });
    const src = (id) => fakeDb.review._rows().find((r) => r.id === id);
    src(1).comment = "Lovely tee, washed well";
    src(2).status = "rejected";
    const r = await sync.syncStoreLink(l, { hasAccess });
    expect(r).toMatchObject({ copied: 0, updated: 1, hidden: 1 });
    const copies = bReviews();
    expect(copies.map((c) => [c.comment, c.status, c.hideReason ?? null])).toEqual([
      ["Lovely tee, washed well", "approved", null],
      ["Good mug", "rejected", "Removed in the linked store"],
    ]);
    // Merchant deleted a copy in B: the next sync copies it again.
    fakeDb.review._seed(fakeDb.review._rows().filter((x) => x.id !== copies[0].id));
    expect(await sync.syncStoreLink(l, { hasAccess })).toMatchObject({ copied: 1 });
    expect(bReviews().filter((c) => c.comment.startsWith("Lovely"))).toHaveLength(1);
  });

  it("two-way links never copy a copy back", async () => {
    const ab = await link();
    const { code } = await sync.createLinkCode(B);
    const ba = await sync.redeemLinkCode(A, code);
    CATALOG[A][114] = "only-in-b"; // A also sells B's product
    await sync.syncStoreLink(ab, { hasAccess });
    const back = await sync.syncStoreLink(ba, { hasAccess });
    expect(back).toMatchObject({ copied: 1, error: null }); // only B's own review
    expect(fakeDb.review._rows().filter((r) => r.storeId === 1 && r.source === "imported").map((r) => r.comment)).toEqual(["B's own review"]);
    expect(await sync.syncStoreLink(ab, { hasAccess })).toMatchObject({ copied: 0 }); // B's review copied into A isn't sent back to B
    delete CATALOG[A][114];
  });

  it("explains a missing plan or an unreachable store, and copies nothing", async () => {
    const l = await link();
    access.value = false;
    expect((await sync.syncStoreLink(l, { hasAccess })).error).toBe("Copying reviews needs the Advanced plan on this store.");
    access.value = true;
    reachable.value = false;
    expect((await sync.syncStoreLink(l, { hasAccess })).error).toContain("Couldn't reach a.myshopify.com");
    expect(bReviews()).toHaveLength(0);
    expect(fakeDb.storeLink._rows()[0].lastResult.error).toContain("Couldn't reach");
  });
});

describe("unlinking", () => {
  it("keeps or removes the copies, and only stores in the link can remove it", async () => {
    const l = await link();
    await sync.syncStoreLink(l, { hasAccess });
    await expect(sync.removeStoreLink("c.myshopify.com", l.id)).rejects.toThrow("already removed");
    expect(await sync.removeStoreLink(B, l.id, { removeCopies: true })).toEqual({ removed: 2 });
    expect(bReviews()).toHaveLength(0);
    expect(fakeDb.review._rows().find((r) => r.id === 6)).toBeTruthy(); // B's own review stays
    expect(fakeDb.syncedReview._rows()).toHaveLength(0);

    const l2 = await link();
    await sync.syncStoreLink(l2, { hasAccess });
    expect(await sync.removeStoreLink(A, l2.id, { removeCopies: true })).toEqual({ removed: 0 }); // source side can't delete B's reviews
    expect(bReviews()).toHaveLength(2);
  });
});

describe("Store sync page", () => {
  const post = (fields) => {
    const body = new FormData();
    for (const [k, v] of Object.entries(fields)) body.append(k, v);
    return route.action({ request: new Request("https://app.example.com/app/store-sync", { method: "POST", body }) });
  };

  it("is Advanced-only", async () => {
    access.value = false;
    expect(await route.loader({ request: new Request("https://app.example.com/app/store-sync") })).toEqual({ isPro: false });
    expect(await post({ intent: "code" })).toEqual({ ok: false, message: "Multi-store sync is part of the Advanced plan." });
  });

  it("makes a code in one store and links + syncs from the other", async () => {
    session.shop = A;
    const made = await post({ intent: "code" });
    expect(made.links.code.code).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    session.shop = B;
    const linked = await post({ intent: "link", code: made.links.code.code, publish: "1" });
    expect(linked).toMatchObject({ ok: true, message: "Store linked: 2 reviews copied" });
    expect(linked.links.incoming[0]).toMatchObject({ sourceShop: A, copied: 2 });
    const page = await route.loader({ request: new Request("https://app.example.com/app/store-sync") });
    expect(page.links.incoming).toHaveLength(1);
    session.shop = A;
    expect((await route.loader({ request: new Request("https://app.example.com/app/store-sync") })).links.outgoing[0].targetShop).toBe(B);
  });
});
