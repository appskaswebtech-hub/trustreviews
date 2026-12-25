// app/utils/google-business.server.js
// OAuth connect flow + full-review sync against Google's Business Profile
// APIs (mybusinessaccountmanagement, mybusinessbusinessinformation, and the
// mybusiness v4 reviews endpoint). Unlike the Places API path
// (google-places.server.js), this needs per-merchant OAuth consent because
// it reads a merchant's own private Business Profile data, not public info.
import crypto from "crypto";
import db from "../db.server";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const SCOPE = "https://www.googleapis.com/auth/business.manage";
const ACCOUNTS_URL = "https://mybusinessaccountmanagement.googleapis.com/v1/accounts";
const INFO_BASE = "https://mybusinessbusinessinformation.googleapis.com/v1";
const REVIEWS_BASE = "https://mybusiness.googleapis.com/v4";

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PAGES = 200; // 200 pages x 50 reviews = 10,000 reviews per sync
const HISTORY_KEEP = 30; // sync log rows kept per shop
// The daily job skips stores that already synced (manually or otherwise)
// within this window.
export const AUTO_SYNC_MIN_GAP_MS = 20 * 60 * 60 * 1000;

// An error whose message is safe to show to the merchant. The raw Google
// response goes to the server log only (`detail`).
export class GoogleBusinessError extends Error {
  constructor(message, { status, detail } = {}) {
    super(message);
    this.name = "GoogleBusinessError";
    this.status = status;
    this.detail = detail;
  }
}

function getRedirectUri() {
  const appUrl = process.env.SHOPIFY_APP_URL || process.env.APP_URL || "";
  return `${appUrl}/auth/google-business-callback`;
}

function getClientCredentials() {
  const clientId = process.env.GOOGLE_BUSINESS_OAUTH_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_BUSINESS_OAUTH_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    console.error("[google-business] GOOGLE_BUSINESS_OAUTH_CLIENT_ID / _SECRET env vars are missing");
    throw new GoogleBusinessError("Google Business Profile connection is not available right now. Please contact support.");
  }
  return { clientId, clientSecret };
}

export function starRatingToNumber(starRating) {
  return { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 }[starRating] || 0;
}

// Turns a failed Google response into a sentence a merchant can act on.
export function friendlyGoogleError(status, bodyText = "") {
  let body = {};
  try { body = JSON.parse(bodyText); } catch { /* not JSON */ }
  const err = body?.error;
  const code = typeof err === "string" ? err : err?.status || "";
  const reasons = (Array.isArray(err?.details) ? err.details : []).map((d) => d?.reason).filter(Boolean);
  const text = `${code} ${reasons.join(" ")} ${typeof err === "object" ? err?.message || "" : ""} ${bodyText}`;

  if (code === "invalid_grant") {
    return "Google access was removed or has expired. Please connect your Google Business Profile again.";
  }
  if (status === 429 || /RATE_LIMIT_EXCEEDED|RESOURCE_EXHAUSTED|quota/i.test(text)) {
    return "Google has not opened Business Profile API access for this app yet, or today's limit was reached. Please try again later.";
  }
  if (status === 403 && /SERVICE_DISABLED|accessNotConfigured|has not been used|is disabled/i.test(text)) {
    return "The Google Business Profile API is not enabled for this app yet. It is waiting for Google's approval.";
  }
  if (status === 401) return "Your Google session has expired. Please connect your Google Business Profile again.";
  if (status === 403) return "This Google account does not have permission to manage this business profile.";
  if (status === 404) return "This business location was not found on Google. Please choose your location again.";
  if (status >= 500) return "Google is not responding right now. Please try again in a few minutes.";
  return `Google request failed (${status}). Please try again.`;
}

async function googleFetch(url, options, context) {
  let response;
  try {
    response = await fetch(url, options);
  } catch (error) {
    console.error(`[google-business] ${context}: network error`, error?.message || error);
    throw new GoogleBusinessError("Could not reach Google. Please try again in a few minutes.");
  }
  if (!response.ok) {
    const bodyText = await response.text().catch(() => "");
    console.error(`[google-business] ${context} failed (${response.status}): ${bodyText.slice(0, 500)}`);
    throw new GoogleBusinessError(friendlyGoogleError(response.status, bodyText), {
      status: response.status,
      detail: bodyText,
    });
  }
  return response.json();
}

export async function buildAuthUrl(shop) {
  const { clientId } = getClientCredentials();
  const state = crypto.randomBytes(24).toString("hex");
  await db.googleOAuthState.create({ data: { state, shop } });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri(),
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `${AUTH_URL}?${params.toString()}`;
}

// Consumes the state row (one-time use) and returns the shop it belongs to.
export async function resolveShopFromState(state) {
  const expired = new GoogleBusinessError("This connect link has expired. Please start again from the app.");
  if (!state) throw expired;
  const row = await db.googleOAuthState.findUnique({ where: { state } });
  if (!row) throw expired;
  await db.googleOAuthState.delete({ where: { state } }).catch(() => {});
  // A state older than 10 minutes is not accepted, even once.
  if (row.createdAt && Date.now() - new Date(row.createdAt).getTime() > STATE_TTL_MS) {
    throw expired;
  }
  await db.googleOAuthState
    .deleteMany({ where: { createdAt: { lt: new Date(Date.now() - STATE_TTL_MS) } } })
    .catch(() => {});
  return row.shop;
}

export async function exchangeCodeForTokens(shop, code) {
  const { clientId, clientSecret } = getClientCredentials();
  const json = await googleFetch(
    TOKEN_URL,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: getRedirectUri(),
        grant_type: "authorization_code",
      }),
    },
    "token exchange",
  );
  const expiresAt = new Date(Date.now() + (json.expires_in || 3600) * 1000);

  // Google only sends a refresh token on the first consent; on a reconnect
  // keep the one already stored.
  const existing = await db.googleBusinessConnection.findUnique({ where: { shop } });
  const refreshToken = json.refresh_token || existing?.refreshToken;
  if (!refreshToken) {
    throw new GoogleBusinessError("Google did not grant offline access. Please try connecting again.");
  }

  await db.googleBusinessConnection.upsert({
    where: { shop },
    update: { accessToken: json.access_token, refreshToken, tokenExpiresAt: expiresAt, lastSyncError: null },
    create: { shop, accessToken: json.access_token, refreshToken, tokenExpiresAt: expiresAt },
  });
}

async function refreshAccessToken(conn) {
  const { clientId, clientSecret } = getClientCredentials();
  const json = await googleFetch(
    TOKEN_URL,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        refresh_token: conn.refreshToken,
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "refresh_token",
      }),
    },
    "token refresh",
  );
  const expiresAt = new Date(Date.now() + (json.expires_in || 3600) * 1000);
  await db.googleBusinessConnection.update({
    where: { shop: conn.shop },
    data: { accessToken: json.access_token, tokenExpiresAt: expiresAt },
  });
  return json.access_token;
}

export async function getValidAccessToken(shop) {
  const conn = await db.googleBusinessConnection.findUnique({ where: { shop } });
  if (!conn?.refreshToken) throw new GoogleBusinessError("Google Business Profile is not connected.");
  if (conn.accessToken && conn.tokenExpiresAt && new Date(conn.tokenExpiresAt).getTime() > Date.now() + 60_000) {
    return conn.accessToken;
  }
  return refreshAccessToken(conn);
}

// A Google account can manage more than one business — enumerate all
// locations so the admin UI can offer a picker.
export async function listAccountsAndLocations(shop) {
  const accessToken = await getValidAccessToken(shop);
  const headers = { Authorization: `Bearer ${accessToken}` };

  const accounts = [];
  let pageToken;
  let pages = 0;
  do {
    const url = new URL(ACCOUNTS_URL);
    url.searchParams.set("pageSize", "20");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const json = await googleFetch(url.toString(), { headers }, "accounts.list");
    accounts.push(...(json.accounts || []));
    pageToken = json.nextPageToken;
  } while (pageToken && ++pages < 20);

  const locations = [];
  let firstError = null;
  for (const account of accounts) {
    let locToken;
    let locPages = 0;
    try {
      do {
        const url = new URL(`${INFO_BASE}/${account.name}/locations`);
        url.searchParams.set("readMask", "name,title");
        url.searchParams.set("pageSize", "100");
        if (locToken) url.searchParams.set("pageToken", locToken);
        const json = await googleFetch(url.toString(), { headers }, "locations.list");
        for (const loc of json.locations || []) {
          locations.push({ accountId: account.name, locationId: loc.name, title: loc.title || loc.name });
        }
        locToken = json.nextPageToken;
      } while (locToken && ++locPages < 20);
    } catch (error) {
      firstError = firstError || error;
    }
  }
  // One account failing is fine if another one returned locations; if
  // nothing came back at all, the merchant needs to see why.
  if (!locations.length && firstError) throw firstError;
  return locations;
}

// v4 reviews live under accounts/{a}/locations/{l}; the business-information
// API returns locations as "locations/{l}", so the account has to be added.
export function buildReviewsUrl(accountId, locationId) {
  const loc = String(locationId || "").replace(/^\/+/, "");
  if (/^accounts\/[^/]+\/locations\/[^/]+$/.test(loc)) return `${REVIEWS_BASE}/${loc}/reviews`;
  const acc = String(accountId || "").replace(/^\/+/, "");
  if (!/^accounts\/[^/]+$/.test(acc) || !/^locations\/[^/]+$/.test(loc)) {
    throw new GoogleBusinessError("Please choose your Google Business location again.");
  }
  return `${REVIEWS_BASE}/${acc}/${loc}/reviews`;
}

export async function connectLocation(shop, { accountId, locationId, locationName }) {
  buildReviewsUrl(accountId, locationId); // validates the ids
  const conn = await db.googleBusinessConnection.findUnique({ where: { shop } });
  if (!conn?.refreshToken) throw new GoogleBusinessError("Google Business Profile is not connected.");
  // Reviews imported from a different location must not show under the new one.
  if (conn.locationId && conn.locationId !== locationId) {
    await db.googleFullReview.deleteMany({ where: { shop } });
  }
  await db.googleBusinessConnection.update({
    where: { shop },
    data: { accountId, locationId, locationName: locationName || locationId, connected: true, lastSyncError: null },
  });
}

// Right after OAuth: if the Google account has exactly one location, pick it
// so the merchant has nothing more to do.
export async function autoConnectSingleLocation(shop) {
  const locations = await listAccountsAndLocations(shop);
  if (locations.length === 1) {
    const [loc] = locations;
    await connectLocation(shop, { accountId: loc.accountId, locationId: loc.locationId, locationName: loc.title });
    return { connected: true, location: loc, locations };
  }
  return { connected: false, locations };
}

async function startLog(shop, trigger) {
  try {
    return await db.googleSyncLog.create({ data: { shop, trigger, status: "running" } });
  } catch (error) {
    // Table not created yet (prisma db push pending) — sync still works.
    console.warn("[google-business] sync log unavailable:", error?.message || error);
    return null;
  }
}

async function finishLog(log, data) {
  if (!log) return;
  try {
    await db.googleSyncLog.update({ where: { id: log.id }, data: { ...data, finishedAt: new Date() } });
    const old = await db.googleSyncLog.findMany({
      where: { shop: log.shop },
      orderBy: { startedAt: "desc" },
      skip: HISTORY_KEEP,
      select: { id: true },
    });
    if (old.length) await db.googleSyncLog.deleteMany({ where: { id: { in: old.map((r) => r.id) } } });
  } catch (error) {
    console.warn("[google-business] sync log update failed:", error?.message || error);
  }
}

export async function getSyncHistory(shop, limit = 10) {
  try {
    return await db.googleSyncLog.findMany({ where: { shop }, orderBy: { startedAt: "desc" }, take: limit });
  } catch {
    return [];
  }
}

const runningSyncs = new Set();

// Follows nextPageToken until every review is fetched — upserts are
// idempotent (shop+reviewId unique constraint), so this is safe to re-run.
// Reviews deleted on Google are removed here too, but only after a complete
// run, so a failed page never wipes reviews.
export async function syncAllReviews(shop, { trigger = "manual" } = {}) {
  const conn = await db.googleBusinessConnection.findUnique({ where: { shop } });
  if (!conn?.connected || !conn.locationId) {
    throw new GoogleBusinessError("Choose your Google Business location first.");
  }
  if (runningSyncs.has(shop)) {
    throw new GoogleBusinessError("A sync is already running. Please wait a moment.");
  }
  runningSyncs.add(shop);
  const log = await startLog(shop, trigger);

  try {
    const baseUrl = buildReviewsUrl(conn.accountId, conn.locationId);
    const accessToken = await getValidAccessToken(shop);
    const seen = new Set();
    let pageToken;
    let pages = 0;

    do {
      const url = new URL(baseUrl);
      url.searchParams.set("pageSize", "50");
      if (pageToken) url.searchParams.set("pageToken", pageToken);
      const json = await googleFetch(
        url.toString(),
        { headers: { Authorization: `Bearer ${accessToken}` } },
        "reviews.list",
      );

      for (const r of json.reviews || []) {
        const reviewId = r.reviewId || r.name;
        if (!reviewId || seen.has(reviewId)) continue;
        const fields = {
          authorName: r.reviewer?.displayName || "Google user",
          rating: starRatingToNumber(r.starRating),
          text: r.comment || "",
          updateTime: r.updateTime ? new Date(r.updateTime) : null,
        };
        await db.googleFullReview.upsert({
          where: { shop_reviewId: { shop, reviewId } },
          update: fields,
          create: { shop, reviewId, ...fields, createTime: r.createTime ? new Date(r.createTime) : null },
        });
        seen.add(reviewId);
      }
      pageToken = json.nextPageToken;
    } while (pageToken && ++pages < MAX_PAGES);

    let removed = 0;
    if (!pageToken) {
      const result = await db.googleFullReview.deleteMany({
        where: { shop, reviewId: { notIn: [...seen] } },
      });
      removed = result?.count || 0;
    }

    await db.googleBusinessConnection.update({
      where: { shop },
      data: { lastSyncedAt: new Date(), lastSyncError: null },
    });
    await finishLog(log, { status: "success", imported: seen.size, removed });
    return { total: seen.size, removed };
  } catch (error) {
    const message = error instanceof GoogleBusinessError ? error.message : "Sync failed. Please try again.";
    if (!(error instanceof GoogleBusinessError)) console.error("[google-business] sync error:", error);
    await db.googleBusinessConnection
      .update({ where: { shop }, data: { lastSyncError: message } })
      .catch(() => {});
    await finishLog(log, { status: "error", error: message });
    throw error instanceof GoogleBusinessError ? error : new GoogleBusinessError(message);
  } finally {
    runningSyncs.delete(shop);
  }
}

// Removes the connection: revokes the token at Google (best effort), then
// deletes the tokens, the imported reviews and the sync history. The
// storefront widget falls back to the Place ID reviews.
export async function disconnectGoogleBusiness(shop) {
  const conn = await db.googleBusinessConnection.findUnique({ where: { shop } });
  if (conn?.refreshToken) {
    try {
      await fetch(REVOKE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: conn.refreshToken }),
      });
    } catch (error) {
      console.warn("[google-business] token revoke failed:", error?.message || error);
    }
  }
  const reviews = await db.googleFullReview.deleteMany({ where: { shop } });
  await db.googleBusinessConnection.deleteMany({ where: { shop } });
  try {
    await db.googleSyncLog.deleteMany({ where: { shop } });
  } catch { /* history table not created yet */ }
  return { removedReviews: reviews?.count || 0 };
}

// Daily job (api.cron.google-sync): syncs every connected store that has not
// synced in the last 20 hours. One store at a time so Google's per-project
// quota is not burst. `hasAccess(shop)` lets the caller skip stores that are
// no longer on a plan with this feature.
export async function runDailySync({ hasAccess, now = Date.now(), limit = 500 } = {}) {
  const cutoff = new Date(now - AUTO_SYNC_MIN_GAP_MS);
  const conns = await db.googleBusinessConnection.findMany({
    where: {
      connected: true,
      locationId: { not: null },
      OR: [{ lastSyncedAt: null }, { lastSyncedAt: { lt: cutoff } }],
    },
    select: { shop: true },
    take: limit,
  });

  const summary = { checked: conns.length, synced: 0, failed: 0, skipped: 0, results: [] };
  for (const { shop } of conns) {
    if (hasAccess && !(await hasAccess(shop))) {
      summary.skipped += 1;
      summary.results.push({ shop, status: "skipped" });
      continue;
    }
    try {
      const { total, removed } = await syncAllReviews(shop, { trigger: "auto" });
      summary.synced += 1;
      summary.results.push({ shop, status: "success", total, removed });
    } catch (error) {
      summary.failed += 1;
      summary.results.push({ shop, status: "error", error: error.message });
    }
  }
  return summary;
}
