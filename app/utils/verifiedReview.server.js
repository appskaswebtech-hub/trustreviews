// "Verified purchase" for reviews.
//
// A review request email (Klaviyo / Shopify Flow) links to the product page
// with ?tr_write=1&tr_rq=<token>. The token names the order and is signed with
// the app secret, so it can't be made up or moved to another store. When a
// review comes back with a valid token for a product that was in that order,
// the review is saved as verified. Every other review stays unverified, and
// widgets only show the "Verified" badge on verified reviews.
import crypto from "node:crypto";
import prisma from "../db.server";

const PARAM = "tr_rq";

function secret() {
  return process.env.SHOPIFY_API_SECRET || "";
}

function b64url(text) {
  return Buffer.from(String(text), "utf8").toString("base64url");
}

function sign(shop, orderId) {
  return crypto.createHmac("sha256", secret()).update(`${shop}|${orderId}`).digest("base64url").slice(0, 22);
}

// Token for one order of one shop. Null without a secret or a real order id.
export function orderToken(shop, orderId) {
  if (!secret() || !shop || !orderId || orderId === "test") return null;
  return `${b64url(orderId)}.${sign(shop, orderId)}`;
}

// The order id inside a valid token for this shop, or null.
export function orderIdFromToken(shop, token) {
  if (!secret() || !shop || typeof token !== "string" || token.length > 200) return null;
  const [idPart, sig] = token.split(".");
  if (!idPart || !sig) return null;
  let orderId;
  try { orderId = Buffer.from(idPart, "base64url").toString("utf8"); } catch { return null; }
  if (!orderId) return null;
  const expected = sign(shop, orderId);
  if (sig.length !== expected.length) return null;
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected)) ? orderId : null;
}

// Adds the token to a review link (unchanged when there is no token).
export function withOrderToken(url, token) {
  if (!url || !token) return url;
  try {
    const u = new URL(url);
    u.searchParams.set(PARAM, token);
    return u.toString();
  } catch {
    return url;
  }
}

// True when the token is valid and the product was part of that order.
export async function isVerifiedPurchase(shop, token, shopifyProductId) {
  const orderId = orderIdFromToken(shop, token);
  if (!orderId || !shopifyProductId) return false;
  const request = await prisma.reviewRequest
    .findUnique({ where: { shop_orderId: { shop, orderId } }, select: { products: true } })
    .catch(() => null);
  const products = Array.isArray(request?.products) ? request.products : [];
  return products.some((p) => String(p?.productId) === String(shopifyProductId));
}
