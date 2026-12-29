// Product rating metafields: Shopify's standard `reviews.rating` and
// `reviews.rating_count` on every product, from its approved reviews.
// Themes, Google Shopping and Search read these. A product with no approved
// reviews has both removed. Needs the write_products scope; without it the
// writes fail quietly (logged once) and nothing else changes.
import db from "../db.server";
import { unauthenticated } from "../shopify.server";

const NS = "reviews";
const BATCH = 12; // 2 metafields per product; metafieldsSet takes up to 25

const SET = `mutation TrRatingsSet($metafields: [MetafieldsSetInput!]!) {
  metafieldsSet(metafields: $metafields) { userErrors { field message code } }
}`;
const DELETE = `mutation TrRatingsDelete($metafields: [MetafieldIdentifierInput!]!) {
  metafieldsDelete(metafields: $metafields) { userErrors { field message } }
}`;
const ENABLE = `mutation TrRatingsEnable($namespace: String!, $key: String!) {
  standardMetafieldDefinitionEnable(ownerType: PRODUCT, namespace: $namespace, key: $key) {
    createdDefinition { id }
    userErrors { field message code }
  }
}`;

export const productGid = (id) => (String(id).startsWith("gid://") ? String(id) : `gid://shopify/Product/${id}`);

// Metafield inputs for one product. avg/count from its approved reviews.
export function ratingMetafields(ownerId, avg, count) {
  const value = Math.min(5, Math.max(1, Math.round(Number(avg) * 10) / 10)).toFixed(1);
  return [
    { ownerId, namespace: NS, key: "rating", type: "rating", value: JSON.stringify({ value, scale_min: "1.0", scale_max: "5.0" }) },
    { ownerId, namespace: NS, key: "rating_count", type: "number_integer", value: String(count) },
  ];
}

async function gql(admin, query, variables) {
  const res = await admin.graphql(query, { variables });
  const json = await res.json();
  if (json?.errors?.length) throw new Error(json.errors[0]?.message || "GraphQL error");
  return json.data;
}

const definitionsReady = new Set();
async function ensureDefinitions(admin, shop) {
  if (definitionsReady.has(shop)) return;
  for (const key of ["rating", "rating_count"]) {
    try {
      const d = await gql(admin, ENABLE, { namespace: NS, key });
      const errs = d?.standardMetafieldDefinitionEnable?.userErrors || [];
      // Already enabled shows up as a user error; that's fine.
      if (errs.length && !errs.some((e) => /taken|already|exists/i.test(`${e.code} ${e.message}`))) {
        console.warn("[product-ratings]", shop, key, errs[0].message);
      }
    } catch (e) {
      console.warn("[product-ratings]", shop, "definition", key, e.message);
    }
  }
  definitionsReady.add(shop);
}

// Writes the metafields for the given products (DB Product ids), or for
// every product of the store with productIds = null. Returns counts.
export async function syncProductRatings(shop, productIds = null, { admin } = {}) {
  const result = { updated: 0, cleared: 0, failed: 0 };
  const store = await db.store.findUnique({ where: { shop }, select: { id: true } });
  if (!store) return result;
  const where = { storeId: store.id, ...(productIds ? { id: { in: [...productIds].filter(Boolean) } } : {}) };
  if (productIds && !where.id.in.length) return result;
  const products = await db.product.findMany({ where, select: { id: true, shopifyProductId: true } });
  if (!products.length) return result;

  const stats = await db.review.groupBy({
    by: ["productId"],
    where: { storeId: store.id, status: "approved", productId: { in: products.map((p) => p.id) } },
    _avg: { rating: true },
    _count: { rating: true },
  });
  const byId = new Map(stats.map((s) => [s.productId, s]));

  if (!admin) ({ admin } = await unauthenticated.admin(shop));
  await ensureDefinitions(admin, shop);

  const withReviews = [], without = [];
  for (const p of products) {
    const s = byId.get(p.id);
    if (s && s._count.rating > 0) withReviews.push({ p, s });
    else without.push(p);
  }

  for (let i = 0; i < withReviews.length; i += BATCH) {
    const chunk = withReviews.slice(i, i + BATCH);
    const fields = chunk.flatMap(({ p, s }) => ratingMetafields(productGid(p.shopifyProductId), s._avg.rating, s._count.rating));
    const ok = await trySet(admin, fields);
    if (ok) { result.updated += chunk.length; continue; }
    // metafieldsSet is all-or-nothing: a deleted product fails the batch.
    // Retry one by one so the rest still get their values.
    for (const { p, s } of chunk) {
      if (await trySet(admin, ratingMetafields(productGid(p.shopifyProductId), s._avg.rating, s._count.rating))) result.updated++;
      else result.failed++;
    }
  }

  for (let i = 0; i < without.length; i += BATCH) {
    const chunk = without.slice(i, i + BATCH);
    const ids = chunk.flatMap((p) => ["rating", "rating_count"].map((key) => ({ ownerId: productGid(p.shopifyProductId), namespace: NS, key })));
    try {
      const d = await gql(admin, DELETE, { metafields: ids });
      if (d?.metafieldsDelete?.userErrors?.length) result.failed += chunk.length;
      else result.cleared += chunk.length;
    } catch (e) {
      logOnce(shop, e.message);
      result.failed += chunk.length;
    }
  }
  return result;

  async function trySet(a, metafields) {
    try {
      const d = await gql(a, SET, { metafields });
      return !(d?.metafieldsSet?.userErrors?.length);
    } catch (e) {
      logOnce(shop, e.message);
      return false;
    }
  }
}

const logged = new Set();
function logOnce(shop, message) {
  const k = `${shop}:${message}`;
  if (logged.has(k)) return;
  logged.add(k);
  console.warn("[product-ratings]", shop, message, /access|scope|denied/i.test(message) ? "(needs the write_products scope)" : "");
}

// ── Queue ─────────────────────────────────────────────────────────────────
// Review changes call queueRatingSync; changes in the same ~2 seconds are
// merged into one run per shop, so a bulk action makes one batch of calls.
const pending = new Map(); // shop -> { ids: Set | "all", timer }
const running = new Map(); // shop -> Promise

export function queueRatingSync(shop, productIds = null) {
  if (!shop || process.env.VITEST) return;
  const entry = pending.get(shop) || { ids: new Set(), timer: null };
  if (productIds === null || entry.ids === "all") entry.ids = "all";
  else for (const id of productIds) if (id) entry.ids.add(id);
  if (entry.ids !== "all" && !entry.ids.size) return;
  clearTimeout(entry.timer);
  entry.timer = setTimeout(() => runQueued(shop), 2000);
  entry.timer.unref?.();
  pending.set(shop, entry);
}

async function runQueued(shop) {
  const entry = pending.get(shop);
  if (!entry) return;
  if (running.has(shop)) { entry.timer = setTimeout(() => runQueued(shop), 2000); return; }
  pending.delete(shop);
  const job = syncProductRatings(shop, entry.ids === "all" ? null : entry.ids)
    .catch((e) => logOnce(shop, e.message))
    .finally(() => running.delete(shop));
  running.set(shop, job);
}

// Product ids of the reviews matching `where` (read before a change that
// moves or deletes them).
export async function productIdsOf(where) {
  const rows = await db.review.findMany({ where, select: { productId: true }, distinct: ["productId"] });
  return rows.map((r) => r.productId).filter(Boolean);
}

// Once per shop per server start: fill the metafields for every product, so
// products that had reviews before this feature get their values too.
const backfilled = new Set();
export function backfillOnce(shop) {
  if (!shop || backfilled.has(shop)) return;
  backfilled.add(shop);
  queueRatingSync(shop, null);
}
