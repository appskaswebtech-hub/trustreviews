/* eslint-env node */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createFakeDb } from "./fakeDb";

const fakeDb = createFakeDb();
// Extra tables the routes read.
fakeDb.googleReviewsWidget = {
  row: null,
  async findUnique() { return this.row; },
  async create({ data }) { this.row = { ...data }; return this.row; },
  async upsert({ create, update }) { this.row = this.row ? { ...this.row, ...update } : { ...create }; return this.row; },
};

const SHOP = "demo.myshopify.com";
const access = { value: true };

vi.mock("../../db.server", () => ({ default: fakeDb }));
vi.mock("../../shopify.server", () => ({
  authenticate: {
    admin: vi.fn(async () => ({ session: { shop: SHOP } })),
    public: { appProxy: vi.fn(async () => ({ session: { shop: SHOP } })) },
  },
}));
vi.mock("../planGuard.server", () => ({ hasAdvancedAccess: vi.fn(async () => access.value) }));
vi.mock("../google-places.server", () => ({ refreshGoogleReviewsCache: vi.fn(), connectFromMapsUrl: vi.fn() }));

const callback = await import("../../routes/auth.google-business-callback");
const cron = await import("../../routes/api.cron.google-sync");
const widgetRoute = await import("../../routes/app.widgets_.google-reviews");
const { isAuthorizedCronRequest } = await import("../cronAuth.server");

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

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

const callbackRequest = (query) => new Request(`https://app.example.com/auth/google-business-callback?${query}`);
const postForm = (fields) => {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  return new Request("https://app.example.com/app/widgets/google-reviews", { method: "POST", body });
};

beforeEach(() => {
  fakeDb._reset();
  fakeDb.googleReviewsWidget.row = null;
  access.value = true;
  process.env.GOOGLE_BUSINESS_OAUTH_CLIENT_ID = "client-id";
  process.env.GOOGLE_BUSINESS_OAUTH_CLIENT_SECRET = "client-secret";
  process.env.SHOPIFY_APP_URL = "https://app.example.com";
  process.env.SHOPIFY_API_KEY = "api-key-123";
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete process.env.CRON_SECRET;
});

describe("Google callback page", () => {
  it("connects, auto-picks the single location and starts the first import", async () => {
    fakeDb.googleOAuthState._seed([{ state: "s1", shop: SHOP, createdAt: new Date() }]);
    mockFetch([
      ["https://oauth2.googleapis.com/token", () => json({ access_token: "a", refresh_token: "r", expires_in: 3600 })],
      [/accounts\?/, () => json({ accounts: [{ name: "accounts/1" }] })],
      [/v1\/accounts\/1\/locations/, () => json({ locations: [{ name: "locations/7", title: "Cafe <b>One</b>" }] })],
      [/v4\/accounts\/1\/locations\/7\/reviews/, () => json({ reviews: [{ reviewId: "g1", starRating: "FIVE", comment: "Great" }] })],
    ]);
    const res = await callback.loader({ request: callbackRequest("code=abc&state=s1") });
    const html = await res.text();
    expect(res.headers.get("Content-Type")).toMatch(/text\/html/);
    expect(html).toContain("Google Business Profile connected");
    expect(html).toContain("Cafe &lt;b&gt;One&lt;/b&gt;"); // escaped
    expect(html).toContain("https://demo.myshopify.com/admin/apps/api-key-123/app/widgets/google-reviews");
    expect(html).toContain("trust-reviews:google-business");
    await vi.waitFor(() => expect(fakeDb.googleFullReview._rows()).toHaveLength(1));
    expect(fakeDb.googleSyncLog._rows()[0].trigger).toBe("connect");
  });

  it("asks the merchant to choose when there are several locations", async () => {
    fakeDb.googleOAuthState._seed([{ state: "s1", shop: SHOP, createdAt: new Date() }]);
    mockFetch([
      ["https://oauth2.googleapis.com/token", () => json({ access_token: "a", refresh_token: "r", expires_in: 3600 })],
      [/accounts\?/, () => json({ accounts: [{ name: "accounts/1" }] })],
      [/locations/, () => json({ locations: [{ name: "locations/1", title: "A" }, { name: "locations/2", title: "B" }] })],
    ]);
    const html = await (await callback.loader({ request: callbackRequest("code=abc&state=s1") })).text();
    expect(html).toContain("choose which business location");
    expect(fakeDb.googleBusinessConnection._rows()[0].connected).toBe(false);
  });

  it("keeps the link when locations can't be loaded yet (API not approved)", async () => {
    fakeDb.googleOAuthState._seed([{ state: "s1", shop: SHOP, createdAt: new Date() }]);
    mockFetch([
      ["https://oauth2.googleapis.com/token", () => json({ access_token: "a", refresh_token: "r", expires_in: 3600 })],
      [/accounts\?/, () => json({ error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "Quota exceeded" } }, 429)],
    ]);
    const html = await (await callback.loader({ request: callbackRequest("code=abc&state=s1") })).text();
    expect(html).toContain("Google account connected");
    expect(html).toContain("not opened Business Profile API access");
    expect(fakeDb.googleBusinessConnection._rows()[0].refreshToken).toBe("r");
  });

  it("explains a denied consent without raw codes", async () => {
    const html = await (await callback.loader({ request: callbackRequest("error=access_denied") })).text();
    expect(html).toContain("Access was not allowed on Google");
  });

  it("rejects an expired link", async () => {
    const html = await (await callback.loader({ request: callbackRequest("code=abc&state=unknown") })).text();
    expect(html).toContain("This connect link has expired");
  });

  it("never shows raw Google error bodies", async () => {
    fakeDb.googleOAuthState._seed([{ state: "s1", shop: SHOP, createdAt: new Date() }]);
    mockFetch([["https://oauth2.googleapis.com/token", () => json({ error: "invalid_grant", error_description: "INTERNAL-SECRET" }, 400)]]);
    const html = await (await callback.loader({ request: callbackRequest("code=abc&state=s1") })).text();
    expect(html).not.toContain("INTERNAL-SECRET");
    expect(html).toContain("Not connected");
  });

  it("flags missing parameters", async () => {
    const html = await (await callback.loader({ request: callbackRequest("state=s1") })).text();
    expect(html).toContain("This link is incomplete");
  });
});

describe("cron endpoint", () => {
  const cronRequest = (headers = {}) =>
    new Request("https://app.example.com/api/cron/google-sync", { method: "POST", headers });

  it("stays closed without CRON_SECRET", async () => {
    const res = await cron.action({ request: cronRequest({ Authorization: "Bearer x" }) });
    expect(res.status).toBe(503);
  });

  it("rejects a wrong or missing secret", async () => {
    process.env.CRON_SECRET = "s3cret-value";
    expect((await cron.action({ request: cronRequest({ Authorization: "Bearer wrong" }) })).status).toBe(401);
    expect((await cron.action({ request: cronRequest() })).status).toBe(401);
  });

  it("runs the daily sync with the right secret", async () => {
    process.env.CRON_SECRET = "s3cret-value";
    fakeDb.googleBusinessConnection._seed([{
      shop: SHOP, accessToken: "t", refreshToken: "r", tokenExpiresAt: new Date(Date.now() + 3600_000),
      accountId: "accounts/1", locationId: "locations/2", connected: true,
    }]);
    mockFetch([[/reviews/, () => json({ reviews: [{ reviewId: "a", starRating: "FOUR" }] })]]);
    const res = await cron.action({ request: cronRequest({ Authorization: "Bearer s3cret-value" }) });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, checked: 1, synced: 1, failed: 0 });
  });

  it("answers GET with 405", async () => {
    expect(cron.loader().status).toBe(405);
  });

  it("accepts the x-cron-secret header too", () => {
    const req = new Request("https://x", { headers: { "x-cron-secret": "abc" } });
    expect(isAuthorizedCronRequest(req, "abc")).toBe(true);
    expect(isAuthorizedCronRequest(req, "abcd")).toBe(false);
    expect(isAuthorizedCronRequest(req, "")).toBe(false);
  });
});

describe("Google Reviews admin page", () => {
  it("loader never sends tokens to the browser", async () => {
    fakeDb.googleBusinessConnection._seed([{
      shop: SHOP, accessToken: "SECRET-ACCESS", refreshToken: "SECRET-REFRESH", connected: true,
      locationName: "Cafe", lastSyncError: "x",
    }]);
    const data = await widgetRoute.loader({ request: new Request("https://app.example.com/app/widgets/google-reviews") });
    expect(JSON.stringify(data)).not.toMatch(/SECRET-/);
    expect(data.business).toEqual({ linked: true, connected: true, locationName: "Cafe", lastSyncedAt: null, lastSyncError: "x" });
    expect(data.syncHistory).toEqual([]);
    expect(data.autoSync).toBe(false);
  });

  it("connect_start returns a Google consent URL", async () => {
    const res = await widgetRoute.action({ request: postForm({ actionType: "connect_start" }) });
    expect(res.ok).toBe(true);
    expect(res.authUrl).toMatch(/^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
  });

  it("refuses everything on the Free plan", async () => {
    access.value = false;
    const res = await widgetRoute.action({ request: postForm({ actionType: "connect_start" }) });
    expect(res).toMatchObject({ ok: false, message: expect.stringMatching(/Advanced plan/) });
  });

  it("pick_location connects and imports right away", async () => {
    fakeDb.googleBusinessConnection._seed([{
      shop: SHOP, accessToken: "t", refreshToken: "r", tokenExpiresAt: new Date(Date.now() + 3600_000), connected: false,
    }]);
    mockFetch([[/v4\/accounts\/1\/locations\/5\/reviews/, () => json({ reviews: [{ reviewId: "a", starRating: "FIVE" }, { reviewId: "b", starRating: "TWO" }] })]]);
    const res = await widgetRoute.action({
      request: postForm({ actionType: "pick_location", accountId: "accounts/1", locationId: "locations/5", locationName: "Shop" }),
    });
    expect(res).toEqual({ ok: true, message: "Location connected. Imported 2 review(s) from Google." });
  });

  it("pick_location reports a failed first import but keeps the location", async () => {
    fakeDb.googleBusinessConnection._seed([{
      shop: SHOP, accessToken: "t", refreshToken: "r", tokenExpiresAt: new Date(Date.now() + 3600_000), connected: false,
    }]);
    mockFetch([[/reviews/, () => json({}, 429)]]);
    const res = await widgetRoute.action({
      request: postForm({ actionType: "pick_location", accountId: "accounts/1", locationId: "locations/5", locationName: "Shop" }),
    });
    expect(res.ok).toBe(false);
    expect(res.message).toMatch(/^Location connected, but the first import failed: Google has not opened/);
    expect(fakeDb.googleBusinessConnection._rows()[0].connected).toBe(true);
  });

  it("list_locations says so when the account has no locations", async () => {
    fakeDb.googleBusinessConnection._seed([{
      shop: SHOP, accessToken: "t", refreshToken: "r", tokenExpiresAt: new Date(Date.now() + 3600_000),
    }]);
    mockFetch([[/accounts\?/, () => json({ accounts: [] })]]);
    const res = await widgetRoute.action({ request: postForm({ actionType: "list_locations" }) });
    expect(res).toMatchObject({ ok: false, message: expect.stringMatching(/No business locations/) });
  });

  it("sync_business reports the count", async () => {
    fakeDb.googleBusinessConnection._seed([{
      shop: SHOP, accessToken: "t", refreshToken: "r", tokenExpiresAt: new Date(Date.now() + 3600_000),
      accountId: "accounts/1", locationId: "locations/2", connected: true,
    }]);
    mockFetch([[/reviews/, () => json({ reviews: [{ reviewId: "a", starRating: "FIVE" }] })]]);
    const res = await widgetRoute.action({ request: postForm({ actionType: "sync_business" }) });
    expect(res).toEqual({ ok: true, message: "Synced 1 review(s) from Google." });
  });

  it("disconnect_business removes the connection", async () => {
    fakeDb.googleBusinessConnection._seed([{ shop: SHOP, accessToken: "t", refreshToken: "r", connected: true }]);
    fakeDb.googleFullReview._seed([{ shop: SHOP, reviewId: "a" }]);
    mockFetch([["https://oauth2.googleapis.com/revoke", () => new Response("")]]);
    const res = await widgetRoute.action({ request: postForm({ actionType: "disconnect_business" }) });
    expect(res).toEqual({ ok: true, message: "Google Business Profile disconnected. Removed 1 imported review(s)." });
    expect(fakeDb.googleBusinessConnection._rows()).toHaveLength(0);
  });

  it("hides unexpected internal errors behind a generic message", async () => {
    fakeDb.googleBusinessConnection._seed([{
      shop: SHOP, accessToken: "t", refreshToken: "r", tokenExpiresAt: new Date(Date.now() + 3600_000),
      accountId: "accounts/1", locationId: "locations/2", connected: true,
    }]);
    const original = fakeDb.googleFullReview.upsert;
    fakeDb.googleFullReview.upsert = async () => { throw new Error("DB password wrong at 10.0.0.1"); };
    mockFetch([[/reviews/, () => json({ reviews: [{ reviewId: "a", starRating: "FIVE" }] })]]);
    const res = await widgetRoute.action({ request: postForm({ actionType: "sync_business" }) });
    fakeDb.googleFullReview.upsert = original;
    expect(res.ok).toBe(false);
    expect(res.message).not.toMatch(/10\.0\.0\.1/);
  });
});
