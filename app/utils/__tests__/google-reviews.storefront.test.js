/* eslint-env node */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createFakeDb } from "./fakeDb";

// Storefront feed (?type=google-reviews) — which reviews the widget gets.
const fakeDb = createFakeDb();
fakeDb.googleReviewsWidget = { row: null, async findUnique() { return this.row; } };
fakeDb.googleFullReview.aggregate = async ({ where }) => {
  const rows = fakeDb.googleFullReview._rows().filter((r) => r.shop === where.shop && r.rating > 0);
  return { _avg: { rating: rows.length ? rows.reduce((s, r) => s + r.rating, 0) / rows.length : null } };
};
const access = { value: true };

vi.mock("../../db.server", () => ({ default: fakeDb }));
vi.mock("../../shopify.server", () => ({
  authenticate: { public: { appProxy: vi.fn(async () => ({ session: { shop: "demo.myshopify.com" } })) } },
}));
vi.mock("../planGuard.server", () => ({ hasAdvancedAccess: vi.fn(async () => access.value) }));
vi.mock("../uploads.server", () => ({ saveUpload: vi.fn(), UploadError: class extends Error {}, cleanStorefrontMediaUrl: (u) => u }));
vi.mock("../widgetTranslations.server", () => ({
  REVIEW_TRANSLATIONS: {}, QA_TRANSLATIONS: {}, SLIDER_TRANSLATIONS: {}, resolveLanguage: () => "en", isStockHeading: () => false,
}));
vi.mock("../reviewTranslation.server", () => ({ translateReviews: vi.fn(), translateQuestions: vi.fn() }));
vi.mock("../events.server", () => ({ notifyIntegrations: vi.fn() }));
vi.mock("../ratings.server", () => ({ batchRatings: vi.fn() }));
vi.mock("../social-video.server", () => ({ getStorefrontContent: vi.fn() }));
vi.mock("../demoReviews.server", () => ({ withDemoData: (response) => response }));
vi.mock("../productCards.server", () => ({ getProductCards: vi.fn(), productExists: vi.fn() }));
vi.mock("../rateLimit.server", () => ({ allowRequest: () => true, clientKey: () => "k", TOO_MANY_MESSAGE: "slow down" }));

const { loader } = await import("../../routes/api.review");

const SHOP = "demo.myshopify.com";
const feed = async (query = "") => {
  const res = await loader({ request: new Request(`https://app.example.com/api/review?type=google-reviews&shop=${SHOP}${query}`) });
  return res.json();
};
const widget = (extra = {}) => ({
  shop: SHOP, style: "minimal_badge", accentColor: "#000", starColor: "#ff0", backgroundColor: "#fff", textColor: "#111",
  reviewsPerPage: 5, cachedDisplayName: "Cafe (Places)", ...extra,
});

beforeEach(() => {
  fakeDb._reset();
  access.value = true;
  fakeDb.googleReviewsWidget.row = null;
});

describe("storefront Google reviews feed", () => {
  it("is off on the Free plan", async () => {
    access.value = false;
    fakeDb.googleReviewsWidget.row = widget({ placeId: "P1", cachedRating: 4.5 });
    expect(await feed()).toEqual({ configured: false, reason: "plan" }); // reason: Theme Editor note only
  });

  it("is off when nothing is set up", async () => {
    fakeDb.googleReviewsWidget.row = widget();
    expect(await feed()).toEqual({ configured: false });
  });

  it("serves the Place ID reviews when no Business Profile is connected", async () => {
    fakeDb.googleReviewsWidget.row = widget({ placeId: "P1", cachedRating: 4.5, cachedReviewCount: 10, cachedReviews: [] });
    const data = await feed();
    expect(data.configured).toBe(true);
    expect(data.placeId).toBe("P1");
    expect(data.totalCount).toBeUndefined();
  });

  it("keeps the Place ID reviews while the connected profile has imported nothing yet", async () => {
    fakeDb.googleReviewsWidget.row = widget({ placeId: "P1", cachedRating: 4.5, cachedReviews: [] });
    fakeDb.googleBusinessConnection._seed([{ shop: SHOP, connected: true, locationName: "Cafe GBP" }]);
    const data = await feed();
    expect(data.configured).toBe(true);
    expect(data.totalCount).toBeUndefined();
  });

  it("serves the imported reviews, paginated, once there are some", async () => {
    fakeDb.googleReviewsWidget.row = widget({ placeId: "P1", cachedRating: 4.5 });
    fakeDb.googleBusinessConnection._seed([{ shop: SHOP, connected: true, locationName: "Cafe GBP" }]);
    fakeDb.googleFullReview._seed(Array.from({ length: 7 }, (_, i) => ({
      shop: SHOP, reviewId: `r${i}`, authorName: `A${i}`, rating: 5, text: "ok", createTime: new Date(2026, 0, i + 1),
    })));
    const data = await feed("&perPage=5&page=1");
    expect(data).toMatchObject({ configured: true, totalCount: 7, page: 1, perPage: 5, rating: 4.5 });
    expect(data.reviews.map((r) => r.authorName)).toEqual(["A1", "A0"]); // newest first, second page
  });

  it("works with a Business Profile only (no Place ID) and averages the rating", async () => {
    fakeDb.googleReviewsWidget.row = widget({ placeId: null, cachedRating: null, cachedDisplayName: null });
    fakeDb.googleBusinessConnection._seed([{ shop: SHOP, connected: true, locationName: "Cafe GBP" }]);
    fakeDb.googleFullReview._seed([
      { shop: SHOP, reviewId: "a", authorName: "A", rating: 5, text: "", createTime: new Date(2026, 0, 2) },
      { shop: SHOP, reviewId: "b", authorName: "B", rating: 4, text: "", createTime: new Date(2026, 0, 1) },
    ]);
    const data = await feed();
    expect(data).toMatchObject({ configured: true, rating: 4.5, totalCount: 2, displayName: "Cafe GBP", placeId: null });
  });

  it("ignores imported rows when the profile is disconnected", async () => {
    fakeDb.googleReviewsWidget.row = widget({ placeId: null, cachedRating: null });
    fakeDb.googleFullReview._seed([{ shop: SHOP, reviewId: "a", rating: 5 }]);
    expect(await feed()).toEqual({ configured: false });
  });
});
