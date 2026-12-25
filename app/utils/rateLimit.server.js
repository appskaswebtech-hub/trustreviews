// app/utils/rateLimit.server.js
// Small in-memory limiter for storefront submissions (reviews, questions,
// uploads, votes) sent through the app proxy.
//  • Key: shop + shopper IP (left-most X-Forwarded-For, which the app proxy
//    sets to the client IP). Shopify sometimes sends one of its own IPs there,
//    so limits are generous: a real shopper never reaches them, a script does.
//  • Logged-in shoppers are keyed by their customer id instead.
//  • Memory only (per Node process): resets on restart, no new tables.

const WINDOW_MS = 10 * 60 * 1000; // 10 minutes

// Requests allowed per key in WINDOW_MS.
export const LIMITS = {
  review: 20,
  question: 20,
  upload: 40,
  vote: 200,
  linkCode: 20, // admin: entering another store's link code
  reviewRequestTest: 5, // admin: Review requests "Send a test"
  reviewRequestRun: 5, // admin: Review requests "Check orders now"
  track: 300, // widget view/click counts: one request per page view at most
};

const hits = new Map(); // key -> number[] (timestamps)
let lastSweep = Date.now();

function sweep(now) {
  if (now - lastSweep < WINDOW_MS) return;
  lastSweep = now;
  for (const [key, list] of hits) {
    const recent = list.filter((t) => now - t < WINDOW_MS);
    if (recent.length) hits.set(key, recent);
    else hits.delete(key);
  }
}

export function clientKey(request, shop) {
  const url = new URL(request.url);
  const customerId = url.searchParams.get("logged_in_customer_id");
  if (customerId) return `${shop}|c:${customerId}`;
  const forwarded = request.headers.get("x-forwarded-for") || "";
  const ip = forwarded.split(",")[0].trim() || request.headers.get("x-real-ip") || "unknown";
  return `${shop}|ip:${ip}`;
}

// Returns true when the request may go ahead (and counts it).
export function allowRequest(kind, key, now = Date.now()) {
  sweep(now);
  const limit = LIMITS[kind];
  if (!limit) return true;
  const mapKey = `${kind}|${key}`;
  const recent = (hits.get(mapKey) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= limit) {
    hits.set(mapKey, recent);
    return false;
  }
  recent.push(now);
  hits.set(mapKey, recent);
  return true;
}

export const TOO_MANY_MESSAGE = "Too many submissions. Please try again in a few minutes.";
