/* eslint-env node */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createFakeDb } from "./fakeDb";

const fakeDb = createFakeDb();
vi.mock("../../db.server", () => ({ default: fakeDb }));

const gb = await import("../google-business.server");
const {
  buildReviewsUrl, friendlyGoogleError, buildAuthUrl, resolveShopFromState, exchangeCodeForTokens,
  getValidAccessToken, listAccountsAndLocations, connectLocation, autoConnectSingleLocation,
  syncAllReviews, getSyncHistory, disconnectGoogleBusiness, runDailySync, GoogleBusinessError,
  AUTO_SYNC_MIN_GAP_MS,
} = gb;

const SHOP = "demo.myshopify.com";
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// Routes fetch() calls by URL. Each handler gets (url, init) and returns a Response.
function mockFetch(routes) {
  const calls = [];
  const fn = vi.fn(async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, init });
    for (const [match, handler] of routes) {
      if (typeof match === "string" ? url.startsWith(match) : match.test(url)) return handler(url, init);
    }
    throw new Error(`Unexpected fetch: ${url}`);
  });
  fn.calls = calls;
  vi.stubGlobal("fetch", fn);
  return fn;
}

function seedConnection(overrides = {}) {
  fakeDb.googleBusinessConnection._seed([{
    shop: SHOP,
    accessToken: "access-1",
    refreshToken: "refresh-1",
    tokenExpiresAt: new Date(Date.now() + 3600_000),
    accountId: "accounts/111",
    locationId: "locations/222",
    locationName: "Demo Cafe",
    connected: true,
    ...overrides,
  }]);
}

const review = (id, stars = "FIVE", extra = {}) => ({
  reviewId: id,
  reviewer: { displayName: `User ${id}` },
  starRating: stars,
  comment: `Comment ${id}`,
  createTime: "2026-01-01T00:00:00Z",
  updateTime: "2026-01-02T00:00:00Z",
  ...extra,
});

beforeEach(() => {
  fakeDb._reset();
  process.env.GOOGLE_BUSINESS_OAUTH_CLIENT_ID = "client-id";
  process.env.GOOGLE_BUSINESS_OAUTH_CLIENT_SECRET = "client-secret";
  process.env.SHOPIFY_APP_URL = "https://app.example.com";
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("buildReviewsUrl", () => {
  it("joins the account and the location for the v4 reviews endpoint", () => {
    expect(buildReviewsUrl("accounts/111", "locations/222"))
      .toBe("https://mybusiness.googleapis.com/v4/accounts/111/locations/222/reviews");
  });
  it("accepts a location that already includes the account", () => {
    expect(buildReviewsUrl(null, "accounts/1/locations/2"))
      .toBe("https://mybusiness.googleapis.com/v4/accounts/1/locations/2/reviews");
  });
  it("rejects missing or malformed ids", () => {
    expect(() => buildReviewsUrl(null, "locations/2")).toThrow(GoogleBusinessError);
    expect(() => buildReviewsUrl("accounts/1", "")).toThrow(GoogleBusinessError);
    expect(() => buildReviewsUrl("accounts/1", "locations/2/../../x")).toThrow(GoogleBusinessError);
  });
});

describe("friendlyGoogleError", () => {
  it("maps Google failures to merchant-readable text", () => {
    expect(friendlyGoogleError(400, '{"error":"invalid_grant"}')).toMatch(/connect your Google Business Profile again/);
    expect(friendlyGoogleError(429, "{}")).toMatch(/not opened Business Profile API access/);
    expect(friendlyGoogleError(403, JSON.stringify({ error: { status: "PERMISSION_DENIED", details: [{ reason: "SERVICE_DISABLED" }] } })))
      .toMatch(/not enabled for this app yet/);
    expect(friendlyGoogleError(403, JSON.stringify({ error: { status: "PERMISSION_DENIED", message: "nope" } })))
      .toMatch(/does not have permission/);
    expect(friendlyGoogleError(401, "")).toMatch(/session has expired/);
    expect(friendlyGoogleError(404, "")).toMatch(/not found on Google/);
    expect(friendlyGoogleError(503, "")).toMatch(/not responding/);
    expect(friendlyGoogleError(418, "teapot")).toBe("Google request failed (418). Please try again.");
  });
  it("treats a quota message on a 403 as the approval problem", () => {
    expect(friendlyGoogleError(403, JSON.stringify({ error: { message: "Quota exceeded for quota metric" } })))
      .toMatch(/not opened Business Profile API access/);
  });
});

describe("OAuth connect", () => {
  it("builds the consent URL and stores a one-time state", async () => {
    const url = new URL(await buildAuthUrl(SHOP));
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("redirect_uri")).toBe("https://app.example.com/auth/google-business-callback");
    expect(url.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/business.manage");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("prompt")).toBe("consent");
    const state = url.searchParams.get("state");
    expect(state).toMatch(/^[0-9a-f]{48}$/);
    expect(fakeDb.googleOAuthState._rows()).toHaveLength(1);

    await expect(resolveShopFromState(state)).resolves.toBe(SHOP);
    await expect(resolveShopFromState(state)).rejects.toThrow(/expired/); // one-time
  });

  it("refuses an expired, unknown or empty state", async () => {
    fakeDb.googleOAuthState._seed([{ state: "old", shop: SHOP, createdAt: new Date(Date.now() - 11 * 60 * 1000) }]);
    await expect(resolveShopFromState("old")).rejects.toThrow(GoogleBusinessError);
    await expect(resolveShopFromState("nope")).rejects.toThrow(GoogleBusinessError);
    await expect(resolveShopFromState("")).rejects.toThrow(GoogleBusinessError);
  });

  it("gives a friendly error when the OAuth client is not configured", async () => {
    delete process.env.GOOGLE_BUSINESS_OAUTH_CLIENT_ID;
    await expect(buildAuthUrl(SHOP)).rejects.toThrow(/not available right now/);
  });

  it("stores tokens on first connect and keeps the refresh token on reconnect", async () => {
    mockFetch([["https://oauth2.googleapis.com/token", () => json({ access_token: "a1", refresh_token: "r1", expires_in: 3600 })]]);
    await exchangeCodeForTokens(SHOP, "code-1");
    let conn = fakeDb.googleBusinessConnection._rows()[0];
    expect(conn).toMatchObject({ shop: SHOP, accessToken: "a1", refreshToken: "r1" });

    mockFetch([["https://oauth2.googleapis.com/token", () => json({ access_token: "a2", expires_in: 3600 })]]);
    await exchangeCodeForTokens(SHOP, "code-2");
    conn = fakeDb.googleBusinessConnection._rows()[0];
    expect(conn).toMatchObject({ accessToken: "a2", refreshToken: "r1" });
  });

  it("fails clearly when Google gives no refresh token on a first connect", async () => {
    mockFetch([["https://oauth2.googleapis.com/token", () => json({ access_token: "a1", expires_in: 3600 })]]);
    await expect(exchangeCodeForTokens(SHOP, "c")).rejects.toThrow(/offline access/);
    expect(fakeDb.googleBusinessConnection._rows()).toHaveLength(0);
  });

  it("does not leak Google's raw response in the error message", async () => {
    mockFetch([["https://oauth2.googleapis.com/token", () => json({ error: "invalid_grant", error_description: "secret detail" }, 400)]]);
    const err = await exchangeCodeForTokens(SHOP, "bad").catch((e) => e);
    expect(err).toBeInstanceOf(GoogleBusinessError);
    expect(err.message).not.toMatch(/secret detail/);
    expect(err.detail).toMatch(/secret detail/);
  });
});

describe("getValidAccessToken", () => {
  it("returns the stored token while it is still valid", async () => {
    seedConnection();
    const fetchMock = mockFetch([]);
    await expect(getValidAccessToken(SHOP)).resolves.toBe("access-1");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refreshes an expired token and saves it", async () => {
    seedConnection({ tokenExpiresAt: new Date(Date.now() - 1000) });
    const fetchMock = mockFetch([["https://oauth2.googleapis.com/token", () => json({ access_token: "fresh", expires_in: 3600 })]]);
    await expect(getValidAccessToken(SHOP)).resolves.toBe("fresh");
    expect(String(fetchMock.calls[0].init.body)).toContain("grant_type=refresh_token");
    expect(fakeDb.googleBusinessConnection._rows()[0].accessToken).toBe("fresh");
  });

  it("throws when the shop never connected", async () => {
    await expect(getValidAccessToken(SHOP)).rejects.toThrow(/not connected/);
  });
});

describe("locations", () => {
  it("lists every location across paginated accounts", async () => {
    seedConnection({ connected: false, accountId: null, locationId: null });
    mockFetch([
      [/accounts\?pageSize=20$/, () => json({ accounts: [{ name: "accounts/1" }], nextPageToken: "p2" })],
      [/accounts\?pageSize=20&pageToken=p2/, () => json({ accounts: [{ name: "accounts/2" }] })],
      [/v1\/accounts\/1\/locations/, (url) => url.includes("pageToken=L2")
        ? json({ locations: [{ name: "locations/12", title: "Shop B" }] })
        : json({ locations: [{ name: "locations/11", title: "Shop A" }], nextPageToken: "L2" })],
      [/v1\/accounts\/2\/locations/, () => json({}, 403)],
    ]);
    const locations = await listAccountsAndLocations(SHOP);
    expect(locations).toEqual([
      { accountId: "accounts/1", locationId: "locations/11", title: "Shop A" },
      { accountId: "accounts/1", locationId: "locations/12", title: "Shop B" },
    ]);
  });

  it("explains the failure when no location could be loaded", async () => {
    seedConnection({ connected: false });
    mockFetch([[/accounts\?/, () => json({ error: { code: 429, status: "RESOURCE_EXHAUSTED" } }, 429)]]);
    await expect(listAccountsAndLocations(SHOP)).rejects.toThrow(/not opened Business Profile API access/);
  });

  it("auto-picks the only location", async () => {
    seedConnection({ connected: false, accountId: null, locationId: null, locationName: null });
    mockFetch([
      [/accounts\?/, () => json({ accounts: [{ name: "accounts/1" }] })],
      [/locations/, () => json({ locations: [{ name: "locations/9", title: "Only Shop" }] })],
    ]);
    const result = await autoConnectSingleLocation(SHOP);
    expect(result.connected).toBe(true);
    expect(fakeDb.googleBusinessConnection._rows()[0]).toMatchObject({
      connected: true, accountId: "accounts/1", locationId: "locations/9", locationName: "Only Shop",
    });
  });

  it("leaves the choice to the merchant when there are several locations", async () => {
    seedConnection({ connected: false, accountId: null, locationId: null });
    mockFetch([
      [/accounts\?/, () => json({ accounts: [{ name: "accounts/1" }] })],
      [/locations/, () => json({ locations: [{ name: "locations/1", title: "A" }, { name: "locations/2", title: "B" }] })],
    ]);
    const result = await autoConnectSingleLocation(SHOP);
    expect(result.connected).toBe(false);
    expect(result.locations).toHaveLength(2);
    expect(fakeDb.googleBusinessConnection._rows()[0].connected).toBe(false);
  });

  it("clears reviews from the old location when the location changes", async () => {
    seedConnection();
    fakeDb.googleFullReview._seed([{ shop: SHOP, reviewId: "old-1" }, { shop: "other.myshopify.com", reviewId: "x" }]);
    await connectLocation(SHOP, { accountId: "accounts/111", locationId: "locations/333", locationName: "New" });
    expect(fakeDb.googleFullReview._rows().map((r) => r.reviewId)).toEqual(["x"]);
    expect(fakeDb.googleBusinessConnection._rows()[0].locationId).toBe("locations/333");
  });

  it("keeps reviews when the same location is picked again", async () => {
    seedConnection();
    fakeDb.googleFullReview._seed([{ shop: SHOP, reviewId: "keep" }]);
    await connectLocation(SHOP, { accountId: "accounts/111", locationId: "locations/222", locationName: "Demo Cafe" });
    expect(fakeDb.googleFullReview._rows()).toHaveLength(1);
  });

  it("rejects a forged location id", async () => {
    seedConnection();
    await expect(connectLocation(SHOP, { accountId: "accounts/1", locationId: "../../evil" })).rejects.toThrow(GoogleBusinessError);
  });
});

describe("syncAllReviews", () => {
  it("calls the v4 endpoint with the account path, paginates and stores every review", async () => {
    seedConnection();
    const fetchMock = mockFetch([
      [/v4\/accounts\/111\/locations\/222\/reviews/, (url) => url.includes("pageToken=p2")
        ? json({ reviews: [review("r3", "THREE")] })
        : json({ reviews: [review("r1"), review("r2", "FOUR")], nextPageToken: "p2" })],
    ]);
    const result = await syncAllReviews(SHOP);
    expect(result).toEqual({ total: 3, removed: 0 });
    expect(fetchMock.calls[0].url).toBe("https://mybusiness.googleapis.com/v4/accounts/111/locations/222/reviews?pageSize=50");
    expect(fetchMock.calls[0].init.headers.Authorization).toBe("Bearer access-1");
    const rows = fakeDb.googleFullReview._rows();
    expect(rows.map((r) => [r.reviewId, r.rating])).toEqual([["r1", 5], ["r2", 4], ["r3", 3]]);
    expect(rows[0]).toMatchObject({ authorName: "User r1", text: "Comment r1" });

    const conn = fakeDb.googleBusinessConnection._rows()[0];
    expect(conn.lastSyncedAt).toBeInstanceOf(Date);
    expect(conn.lastSyncError).toBeNull();

    const [log] = fakeDb.googleSyncLog._rows();
    expect(log).toMatchObject({ shop: SHOP, trigger: "manual", status: "success", imported: 3, removed: 0 });
    expect(log.finishedAt).toBeInstanceOf(Date);
  });

  it("updates edited reviews and removes reviews deleted on Google", async () => {
    seedConnection();
    fakeDb.googleFullReview._seed([
      { shop: SHOP, reviewId: "r1", rating: 1, text: "old" },
      { shop: SHOP, reviewId: "gone", rating: 2, text: "deleted on Google" },
      { shop: "other.myshopify.com", reviewId: "gone", rating: 2 },
    ]);
    mockFetch([[/reviews/, () => json({ reviews: [review("r1", "FIVE", { comment: "edited" })] })]]);
    const result = await syncAllReviews(SHOP, { trigger: "auto" });
    expect(result).toEqual({ total: 1, removed: 1 });
    const rows = fakeDb.googleFullReview._rows();
    expect(rows.filter((r) => r.shop === SHOP)).toEqual([expect.objectContaining({ reviewId: "r1", rating: 5, text: "edited" })]);
    expect(rows.some((r) => r.shop === "other.myshopify.com")).toBe(true); // other stores untouched
  });

  it("handles a location with no reviews", async () => {
    seedConnection();
    mockFetch([[/reviews/, () => json({})]]);
    await expect(syncAllReviews(SHOP)).resolves.toEqual({ total: 0, removed: 0 });
  });

  it("records a friendly error and keeps existing reviews when Google refuses", async () => {
    seedConnection();
    fakeDb.googleFullReview._seed([{ shop: SHOP, reviewId: "keep" }]);
    mockFetch([[/reviews/, () => json({ error: { status: "PERMISSION_DENIED", details: [{ reason: "SERVICE_DISABLED" }] } }, 403)]]);
    await expect(syncAllReviews(SHOP)).rejects.toThrow(/not enabled for this app yet/);
    const conn = fakeDb.googleBusinessConnection._rows()[0];
    expect(conn.lastSyncError).toMatch(/not enabled for this app yet/);
    expect(conn.lastSyncedAt).toBeNull(); // only set on success
    expect(fakeDb.googleFullReview._rows()).toHaveLength(1);
    expect(fakeDb.googleSyncLog._rows()[0]).toMatchObject({ status: "error", error: expect.stringMatching(/not enabled/) });
  });

  it("does not delete anything when a later page fails", async () => {
    seedConnection();
    fakeDb.googleFullReview._seed([{ shop: SHOP, reviewId: "old" }]);
    mockFetch([[/reviews/, (url) => url.includes("pageToken")
      ? json({}, 500)
      : json({ reviews: [review("r1")], nextPageToken: "p2" })]]);
    await expect(syncAllReviews(SHOP)).rejects.toThrow(/not responding/);
    expect(fakeDb.googleFullReview._rows().map((r) => r.reviewId).sort()).toEqual(["old", "r1"]);
  });

  it("clears a previous error after a successful sync", async () => {
    seedConnection({ lastSyncError: "Old problem" });
    mockFetch([[/reviews/, () => json({ reviews: [] })]]);
    await syncAllReviews(SHOP);
    expect(fakeDb.googleBusinessConnection._rows()[0].lastSyncError).toBeNull();
  });

  it("refuses to sync before a location is chosen", async () => {
    seedConnection({ connected: false, locationId: null });
    await expect(syncAllReviews(SHOP)).rejects.toThrow(/Choose your Google Business location/);
  });

  it("blocks a second sync for the same store while one is running", async () => {
    seedConnection();
    let release;
    mockFetch([[/reviews/, () => new Promise((resolve) => { release = () => resolve(json({ reviews: [] })); })]]);
    const first = syncAllReviews(SHOP);
    await vi.waitFor(() => expect(release).toBeTypeOf("function"));
    await expect(syncAllReviews(SHOP)).rejects.toThrow(/already running/);
    release();
    await expect(first).resolves.toEqual({ total: 0, removed: 0 });
    // and the lock is released afterwards
    mockFetch([[/reviews/, () => json({ reviews: [] })]]);
    await expect(syncAllReviews(SHOP)).resolves.toBeTruthy();
  });

  it("still syncs when the history table has not been created yet", async () => {
    seedConnection();
    fakeDb._flags.syncLogMissing = true;
    mockFetch([[/reviews/, () => json({ reviews: [review("r1")] })]]);
    await expect(syncAllReviews(SHOP)).resolves.toEqual({ total: 1, removed: 0 });
  });

  it("keeps only the 30 most recent history rows", async () => {
    seedConnection();
    const old = Array.from({ length: 35 }, (_, i) => ({
      shop: SHOP, trigger: "auto", status: "success", startedAt: new Date(2026, 0, 1, 0, i),
    }));
    fakeDb.googleSyncLog._seed(old);
    mockFetch([[/reviews/, () => json({ reviews: [] })]]);
    await syncAllReviews(SHOP);
    expect(fakeDb.googleSyncLog._rows()).toHaveLength(30);
    const history = await getSyncHistory(SHOP, 10);
    expect(history).toHaveLength(10);
    expect(history[0].status).toBe("success");
    expect(history[0].trigger).toBe("manual"); // newest first
  });

  it("returns an empty history when the table is missing", async () => {
    const original = fakeDb.googleSyncLog.findMany;
    fakeDb.googleSyncLog.findMany = async () => { throw new Error("no table"); };
    await expect(getSyncHistory(SHOP)).resolves.toEqual([]);
    fakeDb.googleSyncLog.findMany = original;
  });
});

describe("disconnectGoogleBusiness", () => {
  it("revokes the token at Google and deletes tokens, reviews and history", async () => {
    seedConnection();
    fakeDb.googleFullReview._seed([{ shop: SHOP, reviewId: "a" }, { shop: SHOP, reviewId: "b" }, { shop: "x.myshopify.com", reviewId: "c" }]);
    fakeDb.googleSyncLog._seed([{ shop: SHOP, status: "success" }]);
    const fetchMock = mockFetch([["https://oauth2.googleapis.com/revoke", () => new Response("", { status: 200 })]]);

    await expect(disconnectGoogleBusiness(SHOP)).resolves.toEqual({ removedReviews: 2 });
    expect(String(fetchMock.calls[0].init.body)).toBe("token=refresh-1");
    expect(fakeDb.googleBusinessConnection._rows()).toHaveLength(0);
    expect(fakeDb.googleFullReview._rows().map((r) => r.reviewId)).toEqual(["c"]);
    expect(fakeDb.googleSyncLog._rows()).toHaveLength(0);
  });

  it("still disconnects when Google cannot be reached", async () => {
    seedConnection();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    await expect(disconnectGoogleBusiness(SHOP)).resolves.toEqual({ removedReviews: 0 });
    expect(fakeDb.googleBusinessConnection._rows()).toHaveLength(0);
  });

  it("is safe to call when nothing is connected", async () => {
    await expect(disconnectGoogleBusiness(SHOP)).resolves.toEqual({ removedReviews: 0 });
  });
});

describe("runDailySync", () => {
  it("syncs only connected stores that are due, skips stores without access and counts failures", async () => {
    const now = Date.now();
    const base = { accessToken: "t", refreshToken: "r", tokenExpiresAt: new Date(now + 3600_000), accountId: "accounts/1", connected: true };
    fakeDb.googleBusinessConnection._seed([
      { ...base, shop: "due.myshopify.com", locationId: "locations/1", lastSyncedAt: new Date(now - AUTO_SYNC_MIN_GAP_MS - 60_000) },
      { ...base, shop: "never.myshopify.com", locationId: "locations/2", lastSyncedAt: null },
      { ...base, shop: "recent.myshopify.com", locationId: "locations/3", lastSyncedAt: new Date(now - 60_000) },
      { ...base, shop: "nopick.myshopify.com", locationId: null, connected: false },
      { ...base, shop: "free.myshopify.com", locationId: "locations/4", lastSyncedAt: null },
      { ...base, shop: "broken.myshopify.com", locationId: "locations/5", lastSyncedAt: null },
    ]);
    mockFetch([
      [/locations\/5\/reviews/, () => json({}, 404)],
      [/reviews/, () => json({ reviews: [review("x")] })],
    ]);
    const hasAccess = vi.fn(async (shop) => shop !== "free.myshopify.com");

    const summary = await runDailySync({ hasAccess, now });
    expect(summary).toMatchObject({ checked: 4, synced: 2, failed: 1, skipped: 1 });
    const byShop = Object.fromEntries(summary.results.map((r) => [r.shop, r.status]));
    expect(byShop).toEqual({
      "due.myshopify.com": "success",
      "never.myshopify.com": "success",
      "free.myshopify.com": "skipped",
      "broken.myshopify.com": "error",
    });
    expect(fakeDb.googleSyncLog._rows().every((r) => r.trigger === "auto")).toBe(true);
    expect(fakeDb.googleBusinessConnection._rows().find((c) => c.shop === "broken.myshopify.com").lastSyncError)
      .toMatch(/not found on Google/);
  });
});
