/* eslint-env node */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createFakeDb } from "./fakeDb";

const fakeDb = createFakeDb();
vi.mock("../../db.server", () => ({ default: fakeDb }));

const { getOverviewMetrics, getAnalytics, getSetupFacts, normalizeRange, percentChange, ANALYTICS_RANGE_OPTIONS } = await import("../dashboardMetrics.server");
const { buildSetupSteps } = await import("../setupSteps");
const { buildReviewWhere, parseReviewFilters, countActiveFilters } = await import("../reviewFilters");
const { spamSignals } = await import("../reviewSignals");

const NOW = new Date("2026-12-24T12:00:00Z");
const daysAgo = (n, h = 0) => new Date(NOW.getTime() - n * 86400000 - h * 3600000);

beforeEach(() => fakeDb._reset());

describe("percentChange / normalizeRange", () => {
  it("computes a one-decimal change and handles a zero base", () => {
    expect(percentChange(12, 10)).toBe(20);
    expect(percentChange(5, 10)).toBe(-50);
    expect(percentChange(1, 3)).toBe(-66.7);
    expect(percentChange(4, 0)).toBeNull(); // nothing to compare with
    expect(percentChange(0, 0)).toBe(0);
  });
  it("only accepts 7, 30 or 90 days", () => {
    expect(normalizeRange("7")).toBe(7);
    expect(normalizeRange(90)).toBe(90);
    expect(normalizeRange("365")).toBe(30);
    expect(normalizeRange(undefined)).toBe(30);
    expect(normalizeRange("365", ANALYTICS_RANGE_OPTIONS)).toBe(365);
  });
});

describe("getOverviewMetrics", () => {
  beforeEach(() => {
    fakeDb.review._seed([
      // current 7 days
      { storeId: 1, rating: 5, status: "approved", reply: "Thanks!", mediaUrl: "/a.jpg", createdAt: daysAgo(0, 1) },
      { storeId: 1, rating: 4, status: "approved", reply: null, createdAt: daysAgo(1) },
      { storeId: 1, rating: 2, status: "pending", createdAt: daysAgo(2) },
      { storeId: 1, rating: 3, status: "approved", reply: "  ", createdAt: daysAgo(6) }, // blank reply doesn't count
      // previous 7 days
      { storeId: 1, rating: 5, status: "approved", reply: "x", createdAt: daysAgo(8) },
      { storeId: 1, rating: 3, status: "approved", createdAt: daysAgo(10) },
      // older than both periods, and another store
      { storeId: 1, rating: 1, status: "approved", createdAt: daysAgo(30) },
      { storeId: 2, rating: 1, status: "approved", createdAt: daysAgo(1) },
    ]);
  });

  it("compares the period with the one before it", async () => {
    const m = await getOverviewMetrics(1, { days: 7, now: NOW });
    expect(m.range).toBe(7);
    expect(m.current).toEqual({
      collected: 4, approved: 3, avgRating: 4, replied: 1, replyRate: 33.3, withMedia: 1, mediaRate: 25,
    });
    expect(m.previous).toMatchObject({ collected: 2, approved: 2, avgRating: 4, replied: 1, replyRate: 50 });
    expect(m.change).toEqual({ collected: 100, avgRating: 0, replyRate: -16.7, mediaRate: 25 });
  });

  it("has one point per day, today last, with every metric and the previous period", async () => {
    const m = await getOverviewMetrics(1, { days: 7, now: NOW });
    expect(m.bucketDays).toBe(1);
    expect(m.series).toHaveLength(7);
    expect(m.series[6]).toEqual({
      date: "2026-12-24", count: 1, avgRating: 5, replyRate: 100, mediaRate: 100,
      prevCount: 0, prevAvgRating: null, prevReplyRate: null, prevMediaRate: null,
    });
    // 2026-12-16 (previous period) lines up with 2026-12-23
    expect(m.series[5]).toEqual({
      date: "2026-12-23", count: 1, avgRating: 4, replyRate: 0, mediaRate: 0,
      prevCount: 1, prevAvgRating: 5, prevReplyRate: 100, prevMediaRate: 0,
    });
    // only a pending review: counted, but no rating or reply rate to show
    expect(m.series[4]).toMatchObject({ date: "2026-12-22", count: 1, avgRating: null, replyRate: null, mediaRate: 0 });
    expect(m.series.reduce((s, d) => s + d.count, 0)).toBe(4);
    expect(m.series.reduce((s, d) => s + d.prevCount, 0)).toBe(2);
  });

  it("reports empty periods without inventing numbers", async () => {
    const m = await getOverviewMetrics(99, { days: 30, now: NOW });
    expect(m.current).toMatchObject({ collected: 0, avgRating: null, replyRate: null, mediaRate: null });
    expect(m.change).toEqual({ collected: 0, avgRating: null, replyRate: null, mediaRate: null });
  });
});

describe("getAnalytics", () => {
  beforeEach(() => {
    fakeDb.product._seed([
      { id: 10, storeId: 1, shopifyProductId: "111" },
      { id: 11, storeId: 1, shopifyProductId: "222" },
      { id: 12, storeId: 1, shopifyProductId: "333" },
    ]);
    const r = (productId, rating, status, day, extra = {}) => ({ storeId: 1, productId, rating, status, createdAt: daysAgo(day), ...extra });
    fakeDb.review._seed([
      r(10, 5, "approved", 1), r(10, 4, "approved", 2), r(10, 5, "approved", 3), r(10, 5, "pending", 4),
      r(11, 1, "approved", 1, { source: "imported" }), r(11, 2, "rejected", 2, { source: "imported" }), r(11, 3, "approved", 5),
      r(12, 2, "approved", 3),
      r(null, 4, "approved", 6),
      r(12, 1, "approved", 40), // previous 30 days: not in the breakdowns
      { storeId: 2, productId: 10, rating: 1, status: "approved", createdAt: daysAgo(1) }, // another store
    ]);
  });

  it("breaks the period down by rating, status, source and product", async () => {
    const a = await getAnalytics(1, { days: 30, now: NOW });
    expect(a.current.collected).toBe(9);
    expect(a.ratings).toEqual({ 5: 3, 4: 2, 3: 1, 2: 2, 1: 1 });
    expect(a.statuses).toEqual({ approved: 7, pending: 1, rejected: 1 });
    expect(a.sources).toEqual({ storefront: 7, imported: 2 });
    expect(a.unassigned).toBe(1);
    expect(a.topProducts).toEqual([
      { productId: 10, count: 4, avgRating: 4.8, low: 0, prevCount: 0, prevAvgRating: null, ratingChange: null, shopifyProductId: "111" },
      { productId: 11, count: 3, avgRating: 2, low: 2, prevCount: 0, prevAvgRating: null, ratingChange: null, shopifyProductId: "222" },
      // product 12 had a 1-star review in the previous 30 days: 1.0 -> 2.0
      { productId: 12, count: 1, avgRating: 2, low: 1, prevCount: 1, prevAvgRating: 1, ratingChange: 1, shopifyProductId: "333" },
    ]);
    expect(a.products).toBeUndefined(); // only with allProducts
    // lowest rated: under 4 stars with at least 3 reviews (12 has 1 review, 10 averages 4.8)
    expect(a.lowestRated.map((p) => p.productId)).toEqual([11]);
    expect(a.previous.collected).toBe(1);
  });

  it("returns every reviewed product, most reviewed first, when asked (CSV export)", async () => {
    for (let i = 0; i < 12; i += 1) {
      await fakeDb.product.create({ data: { id: 100 + i, storeId: 1, shopifyProductId: String(900 + i) } });
      await fakeDb.review.create({ data: { storeId: 1, productId: 100 + i, rating: 4, status: "approved", createdAt: daysAgo(2) } });
    }
    const a = await getAnalytics(1, { days: 30, now: NOW, allProducts: true });
    expect(a.topProducts).toHaveLength(10); // the on-page list stays short
    expect(a.products).toHaveLength(15); // 3 earlier products + 12 new ones
    expect(a.products[0]).toMatchObject({ productId: 10, count: 4, shopifyProductId: "111" });
    expect(a.products.every((p) => p.shopifyProductId)).toBe(true);
  });

  it("measures each product's rating change against its own previous period", async () => {
    await fakeDb.review.create({ data: { storeId: 1, productId: 11, rating: 5, status: "approved", createdAt: daysAgo(35) } });
    await fakeDb.review.create({ data: { storeId: 1, productId: 11, rating: 4, status: "approved", createdAt: daysAgo(50) } });
    const a = await getAnalytics(1, { days: 30, now: NOW });
    const p11 = a.topProducts.find((p) => p.productId === 11);
    expect(p11).toMatchObject({ avgRating: 2, prevCount: 2, prevAvgRating: 4.5, ratingChange: -2.5 });
  });

  it("shows a year as weekly points ending today", async () => {
    const a = await getAnalytics(1, { days: 365, now: NOW });
    expect(a.range).toBe(365);
    expect(a.bucketDays).toBe(7);
    expect(a.series).toHaveLength(53); // 52 full weeks + 1 leftover day at the start
    expect(a.series[0].endDate).toBeUndefined();
    expect(a.series[52]).toMatchObject({ date: "2026-12-18", endDate: "2026-12-24" });
    expect(a.series.reduce((s, d) => s + d.count, 0)).toBe(10);
  });

  it("falls back to 30 days for an unknown range and handles an empty store", async () => {
    const a = await getAnalytics(99, { days: "abc", now: NOW });
    expect(a.range).toBe(30);
    expect(a.current.collected).toBe(0);
    expect(a.topProducts).toEqual([]);
    expect(a.lowestRated).toEqual([]);
    expect(a.series.every((d) => d.count === 0 && d.avgRating === null)).toBe(true);
  });
});

describe("setup guide", () => {
  it("reads the server-side steps", async () => {
    let facts = await getSetupFacts("demo.myshopify.com", 1);
    expect(facts).toEqual({ hasReviews: false, hasReply: false, customized: false });

    const t = new Date("2026-12-01T00:00:00Z");
    fakeDb.review._seed([{ storeId: 1, rating: 5, reply: "Thank you" }]);
    fakeDb.widget._seed([
      { shop: "demo.myshopify.com", createdAt: t, updatedAt: new Date(t.getTime() + 500) }, // never saved
      { shop: "demo.myshopify.com", createdAt: t, updatedAt: new Date(t.getTime() + 60_000) }, // saved
    ]);
    facts = await getSetupFacts("demo.myshopify.com", 1);
    expect(facts).toEqual({ hasReviews: true, hasReply: true, customized: true });
  });

  it("an unsaved widget row is not 'customized'", async () => {
    const t = new Date();
    fakeDb.widget._seed([{ shop: "demo.myshopify.com", createdAt: t, updatedAt: t }]);
    expect((await getSetupFacts("demo.myshopify.com", 1)).customized).toBe(false);
  });

  it("combines facts with the theme status", () => {
    const facts = { hasReviews: true, hasReply: false, customized: true };
    const states = (theme) => buildSetupSteps(facts, theme).map((s) => s.state);
    expect(states(undefined)).toEqual(["checking", "done", "checking", "done", "todo"]);
    expect(states({ readable: false })).toEqual(["unknown", "done", "unknown", "done", "todo"]);
    expect(states({ readable: true, embedOn: true, widgets: [{ active: false }, { active: true }] }))
      .toEqual(["done", "done", "done", "done", "todo"]);
    expect(states({ readable: true, embedOn: false, widgets: [] })).toEqual(["todo", "done", "todo", "done", "todo"]);
  });
});

describe("review filters", () => {
  it("keeps only valid values", () => {
    const f = parseReviewFilters(new URLSearchParams("rating=5&source=hacker&media=photo&date=7&replied=no&x=1"));
    expect(f).toEqual({ rating: "5", media: "photo", date: "7", replied: "no" });
    expect(parseReviewFilters({ rating: "9", date: "" })).toEqual({});
    expect(countActiveFilters(f)).toBe(4);
  });

  it("always scopes to the store, even with odd input", () => {
    const where = buildReviewWhere(7, { tab: "drop table", filters: { rating: "1 OR 1=1" } });
    expect(where).toEqual({ storeId: 7 });
  });

  // Runs the where clause against real-looking rows.
  describe("against reviews", () => {
    const run = async (opts) => {
      const rows = await fakeDb.review.findMany({ where: buildReviewWhere(1, { now: NOW, ...opts }) });
      return rows.map((r) => r.customer).sort();
    };
    beforeEach(() => {
      fakeDb.review._seed([
        { storeId: 1, customer: "Ann", rating: 5, status: "approved", source: "storefront", mediaUrl: "/a.jpg", mediaType: "image/jpeg", reply: "Thanks", comment: "Lovely shirt", createdAt: daysAgo(1), productId: 10 },
        { storeId: 1, customer: "Bob", rating: 2, status: "pending", source: "imported", mediaUrl: "/b.mp4", mediaType: "video/mp4", comment: "Too small", createdAt: daysAgo(20), productId: 11 },
        { storeId: 1, customer: "Cid", rating: 3, status: "rejected", source: "storefront", comment: "Okay", title: "Fine HOODIE", createdAt: daysAgo(100), productId: 12 },
        { storeId: 2, customer: "Zed", rating: 5, status: "approved", source: "storefront", comment: "Other store", createdAt: daysAgo(1) },
      ]);
    });

    it("filters by tab, rating, source, media, date and reply", async () => {
      expect(await run({})).toEqual(["Ann", "Bob", "Cid"]);
      expect(await run({ tab: "pending" })).toEqual(["Bob"]);
      expect(await run({ filters: { rating: "5" } })).toEqual(["Ann"]);
      expect(await run({ filters: { rating: "low" } })).toEqual(["Bob", "Cid"]);
      expect(await run({ filters: { source: "imported" } })).toEqual(["Bob"]);
      expect(await run({ filters: { media: "with" } })).toEqual(["Ann", "Bob"]);
      expect(await run({ filters: { media: "photo" } })).toEqual(["Ann"]);
      expect(await run({ filters: { media: "video" } })).toEqual(["Bob"]);
      expect(await run({ filters: { media: "none" } })).toEqual(["Cid"]);
      expect(await run({ filters: { date: "30" } })).toEqual(["Ann", "Bob"]);
      expect(await run({ filters: { date: "7" } })).toEqual(["Ann"]);
      expect(await run({ filters: { replied: "yes" } })).toEqual(["Ann"]);
      expect(await run({ filters: { replied: "no" } })).toEqual(["Bob", "Cid"]);
      expect(await run({ tab: "approved", filters: { rating: "low" } })).toEqual([]);
    });

    it("searches text, title and matched products together with filters", async () => {
      expect(await run({ search: "small" })).toEqual(["Bob"]);
      expect(await run({ search: "hoodie" })).toEqual(["Cid"]);
      expect(await run({ search: "tee", productIds: [10] })).toEqual(["Ann"]); // product name matched in Shopify
      expect(await run({ search: "tee", productIds: [10], filters: { rating: "low" } })).toEqual([]);
    });
  });
});

describe("spam signals", () => {
  it("passes a normal review", () => {
    expect(spamSignals({ comment: "Great fit and the fabric feels soft. Washed twice, still good." }))
      .toEqual({ reasons: [], possibleSpam: false });
  });
  it("flags links, contact details and duplicates on their own", () => {
    expect(spamSignals({ comment: "Cheap watches at www.example-deals.com" }).possibleSpam).toBe(true);
    expect(spamSignals({ comment: "Nice" }, { duplicateCount: 2 }).reasons).toContain("Same text as 2 other reviews");
    expect(spamSignals({ comment: "ok product" }, { sameEmailRecent: 4 }).possibleSpam).toBe(true);
    expect(spamSignals({ comment: "Call me on +1 415 555 0199 for wholesale" }).reasons).toContain("Contains contact details");
  });
  it("needs two weak signals before flagging", () => {
    const one = spamSignals({ comment: "GREAT PRODUCT I LOVE IT SO MUCH" });
    expect(one.reasons).toEqual(["Mostly capital letters"]);
    expect(one.possibleSpam).toBe(false);
    const two = spamSignals({ comment: "BUY BUY BUY BUY BUY BUY BUY BUY!!!!!!!!" });
    expect(two.possibleSpam).toBe(true);
  });
  it("does not treat a sentence ending as a link", () => {
    expect(spamSignals({ comment: "Arrived fast.Quality is good. Would buy again." }).reasons).toEqual([]);
  });
});
