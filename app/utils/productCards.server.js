// Product title / link / small image for review cards on storefront widgets
// (Happy Customers Page). The DB only stores Shopify product ids, so the details
// come from the Admin API with the shop's offline session, cached in memory.
import { unauthenticated } from "../shopify.server";

const TTL_MS = 60 * 60 * 1000; // 1 hour
const MAX_ENTRIES = 5000;
const cache = new Map(); // `${shop}:${id}` -> { at, card }

const fresh = (entry) => entry && Date.now() - entry.at < TTL_MS;

// When the Admin API can't be used for a shop (no offline session yet, e.g.
// reinstall pending, or an API error), skip it for a few minutes instead of
// failing (and logging) on every storefront request.
const FAIL_TTL_MS = 5 * 60 * 1000;
const failedShops = new Map(); // shop -> time of the last failure
const recentlyFailed = (shop) => Date.now() - (failedShops.get(shop) || 0) < FAIL_TTL_MS;
function noteFailure(shop, where, err) {
  if (!recentlyFailed(shop)) console.error(`[productCards] ${where} failed for ${shop} (pausing 5 min):`, err?.message || err);
  failedShops.set(shop, Date.now());
  if (failedShops.size > 2000) failedShops.delete(failedShops.keys().next().value);
}

/**
 * @param {string} shop
 * @param {string[]} shopifyProductIds numeric Shopify product ids
 * @returns {Promise<Map<string, {title: string, url: string, image: string} | null>>}
 */
export async function getProductCards(shop, shopifyProductIds) {
  const out = new Map();
  const missing = [];
  for (const id of new Set(shopifyProductIds.filter(Boolean).map(String))) {
    const hit = cache.get(`${shop}:${id}`);
    if (fresh(hit)) out.set(id, hit.card);
    else missing.push(id);
  }
  if (!missing.length || recentlyFailed(shop)) return out;

  try {
    const { admin } = await unauthenticated.admin(shop);
    for (let i = 0; i < missing.length; i += 50) {
      const chunk = missing.slice(i, i + 50);
      const response = await admin.graphql(
        `#graphql
          query ReviewProductCards($ids: [ID!]!) {
            nodes(ids: $ids) {
              ... on Product {
                id
                title
                handle
                status
                onlineStoreUrl
                featuredImage { url(transform: { maxWidth: 160, maxHeight: 160 }) altText }
              }
            }
          }`,
        { variables: { ids: chunk.map((id) => `gid://shopify/Product/${id}`) } },
      );
      const json = await response.json();
      const found = new Set();
      for (const node of json?.data?.nodes || []) {
        if (!node?.id) continue;
        const id = node.id.split("/").pop();
        found.add(id);
        // Draft / archived products: no product row. Active but not on the
        // Online Store channel: name and image only, no link (it would 404).
        const card = node.status === "ACTIVE"
          ? { title: node.title, url: node.onlineStoreUrl ? `/products/${node.handle}` : null, image: node.featuredImage?.url || "" }
          : null;
        out.set(id, card);
        remember(shop, id, card);
      }
      for (const id of chunk) if (!found.has(id)) { out.set(id, null); remember(shop, id, null); }
    }
  } catch (err) {
    // Missing session / API error: cards render without the product row.
    noteFailure(shop, "lookup", err);
  }
  return out;
}

// Whether a Shopify product id belongs to this shop, before a storefront
// submission creates a Product row for it. Returns false only when Shopify
// says the product doesn't exist; when the API can't be asked (no session,
// error) it returns true, so real shoppers are never blocked.
const existsCache = new Map(); // `${shop}:${id}` -> { at, exists }
export async function productExists(shop, shopifyProductId) {
  const id = String(shopifyProductId || "");
  if (!/^\d+$/.test(id)) return false;
  const key = `${shop}:${id}`;
  const hit = existsCache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.exists;
  if (recentlyFailed(shop)) return true;
  try {
    const { admin } = await unauthenticated.admin(shop);
    const response = await admin.graphql(
      `#graphql
        query ReviewProductExists($id: ID!) { product(id: $id) { id } }`,
      { variables: { id: `gid://shopify/Product/${id}` } },
    );
    const json = await response.json();
    if (json?.errors?.length) throw new Error(json.errors[0]?.message || "GraphQL error");
    const exists = Boolean(json?.data?.product?.id);
    if (existsCache.size >= MAX_ENTRIES) existsCache.delete(existsCache.keys().next().value);
    existsCache.set(key, { at: Date.now(), exists });
    return exists;
  } catch (err) {
    noteFailure(shop, "product check", err);
    return true;
  }
}

function remember(shop, id, card) {
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value);
  cache.set(`${shop}:${id}`, { at: Date.now(), card });
}
