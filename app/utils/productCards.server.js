// Product title / link / small image for review cards on storefront widgets
// (Happy Customers Page). The DB only stores Shopify product ids, so the details
// come from the Admin API with the shop's offline session, cached in memory.
import { unauthenticated } from "../shopify.server";

const TTL_MS = 60 * 60 * 1000; // 1 hour
const MAX_ENTRIES = 5000;
const cache = new Map(); // `${shop}:${id}` -> { at, card }

const fresh = (entry) => entry && Date.now() - entry.at < TTL_MS;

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
  if (!missing.length) return out;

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
    console.error("[productCards] lookup failed:", err?.message || err);
  }
  return out;
}

function remember(shop, id, card) {
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value);
  cache.set(`${shop}:${id}`, { at: Date.now(), card });
}
