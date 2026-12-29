// Multi-store sync: a merchant with several Shopify stores links them with a
// one-time code, then the published reviews of one store (source) are copied
// into the other (target) for products with the same handle.
//  • Only the source store's own published reviews are copied (never reviews
//    that were themselves copied in), so two-way links can't loop.
//  • The shopper's email is not copied.
//  • Re-syncing updates changed copies and hides copies whose original was
//    unpublished or deleted.
// Uses each store's offline session (unauthenticated.admin), so the app must
// be installed on both stores.
import { randomInt } from "node:crypto";
import { queueRatingSync } from "./productRatings.server";
import db from "../db.server";
import { unauthenticated } from "../shopify.server";

export class StoreSyncError extends Error {}

export const CODE_TTL_MS = 30 * 60 * 1000;
const MAX_REVIEWS_PER_SYNC = 2000;
const HANDLE_BATCH = 25;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I

export function newLinkCode() {
  let code = "";
  for (let i = 0; i < 10; i++) code += CODE_CHARS[randomInt(CODE_CHARS.length)];
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}
const cleanCode = (value) => String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export async function createLinkCode(shop, { now = new Date() } = {}) {
  const code = newLinkCode();
  const expiresAt = new Date(now.getTime() + CODE_TTL_MS);
  await db.storeLinkCode.upsert({ where: { shop }, update: { code, expiresAt }, create: { shop, code, expiresAt } });
  return { code, expiresAt };
}

// The target store enters the source store's code.
export async function redeemLinkCode(targetShop, rawCode, { publish = true, now = new Date() } = {}) {
  const clean = cleanCode(rawCode);
  if (clean.length !== 10) throw new StoreSyncError("Enter the 10-character code shown in the other store.");
  const code = `${clean.slice(0, 5)}-${clean.slice(5)}`;
  const row = await db.storeLinkCode.findUnique({ where: { code } });
  if (!row || new Date(row.expiresAt) < now) throw new StoreSyncError("This code is wrong or has expired. Make a new one in the other store.");
  if (row.shop === targetShop) throw new StoreSyncError("This code is from this store. Enter it in the other store's Trust Reviews app.");
  await db.storeLinkCode.delete({ where: { code } }); // one use only
  const existing = await db.storeLink.findUnique({ where: { sourceShop_targetShop: { sourceShop: row.shop, targetShop } } });
  if (existing) throw new StoreSyncError(`This store already copies reviews from ${row.shop}.`);
  return db.storeLink.create({ data: { sourceShop: row.shop, targetShop, publish: Boolean(publish) } });
}

export async function getStoreLinks(shop) {
  try {
    const [incoming, outgoing, code] = await Promise.all([
      db.storeLink.findMany({ where: { targetShop: shop }, orderBy: { createdAt: "asc" } }),
      db.storeLink.findMany({ where: { sourceShop: shop }, orderBy: { createdAt: "asc" } }),
      db.storeLinkCode.findUnique({ where: { shop } }),
    ]);
    const counts = await Promise.all(incoming.map((l) => db.syncedReview.count({ where: { linkId: l.id } })));
    return {
      available: true,
      incoming: incoming.map((l, i) => ({ ...l, copied: counts[i] })),
      outgoing,
      code: code && new Date(code.expiresAt) > new Date() ? { code: code.code, expiresAt: code.expiresAt } : null,
    };
  } catch {
    return { available: false, incoming: [], outgoing: [], code: null };
  }
}

// Removes a link this store is part of. removeCopies (target side only)
// also deletes the copied reviews from this store.
export async function removeStoreLink(shop, id, { removeCopies = false } = {}) {
  const link = await db.storeLink.findFirst({ where: { id: Number(id), OR: [{ sourceShop: shop }, { targetShop: shop }] } });
  if (!link) throw new StoreSyncError("This link was already removed.");
  const maps = await db.syncedReview.findMany({ where: { linkId: link.id }, select: { targetReviewId: true } });
  let removed = 0;
  if (removeCopies && link.targetShop === shop && maps.length) {
    const target = await db.store.findUnique({ where: { shop }, select: { id: true } });
    if (target) {
      ({ count: removed } = await db.review.deleteMany({ where: { id: { in: maps.map((m) => m.targetReviewId) }, storeId: target.id } }));
    }
  }
  await db.syncedReview.deleteMany({ where: { linkId: link.id } });
  await db.storeLink.delete({ where: { id: link.id } });
  return { removed };
}

// ── Shopify lookups ────────────────────────────────────────────────────────
async function adminFor(shop) {
  try {
    const { admin } = await unauthenticated.admin(shop);
    return admin;
  } catch {
    throw new StoreSyncError(`Couldn't reach ${shop}. Check that Trust Reviews is still installed there.`);
  }
}

async function gql(admin, query, variables) {
  const res = await admin.graphql(query, { variables });
  const json = await res.json();
  if (json?.errors?.length) throw new Error(json.errors[0]?.message || "GraphQL error");
  return json.data;
}

// numeric product id -> handle, in the source store.
async function handlesFor(admin, ids) {
  const out = new Map();
  for (let i = 0; i < ids.length; i += 250) {
    const data = await gql(admin, `query ($ids: [ID!]!) { nodes(ids: $ids) { ... on Product { id handle } } }`,
      { ids: ids.slice(i, i + 250).map((id) => `gid://shopify/Product/${id}`) });
    for (const n of data?.nodes || []) if (n?.id && n.handle) out.set(n.id.split("/").pop(), n.handle);
  }
  return out;
}

// handle -> numeric product id, in the target store.
async function idsForHandles(admin, handles) {
  const out = new Map();
  for (let i = 0; i < handles.length; i += HANDLE_BATCH) {
    const batch = handles.slice(i, i + HANDLE_BATCH);
    const query = batch.map((h) => `handle:'${h.replace(/['\\]/g, "")}'`).join(" OR ");
    const data = await gql(admin, `query ($q: String!, $n: Int!) { products(first: $n, query: $q) { nodes { id handle } } }`, { q: query, n: batch.length });
    for (const n of data?.products?.nodes || []) if (n?.handle && batch.includes(n.handle)) out.set(n.handle, n.id.split("/").pop());
  }
  return out;
}

const COPY_FIELDS = ["rating", "title", "comment", "customer", "mediaUrl", "mediaType", "fileName", "reply", "repliedAt", "isVerified"];
const copyValue = (r, k) => (k === "isVerified" ? r[k] === true : r[k] ?? null);
const changed = (a, b) => COPY_FIELDS.some((k) => String(copyValue(a, k) ?? "") !== String(copyValue(b, k) ?? ""));

// ── Sync one link ──────────────────────────────────────────────────────────
export async function syncStoreLink(link, { now = new Date(), hasAccess } = {}) {
  const result = { copied: 0, updated: 0, hidden: 0, unmatched: 0, error: null };
  try {
    if (hasAccess && !(await hasAccess(link.targetShop))) {
      throw new StoreSyncError("Copying reviews needs the Advanced plan on this store.");
    }
    const source = await db.store.findUnique({ where: { shop: link.sourceShop }, select: { id: true } });
    const target = await db.store.upsert({ where: { shop: link.targetShop }, update: {}, create: { shop: link.targetShop }, select: { id: true } });
    const maps = await db.syncedReview.findMany({ where: { linkId: link.id } });
    const mapBySource = new Map(maps.map((m) => [m.sourceReviewId, m]));

    // Reviews copied INTO the source store are never passed on.
    const intoSource = source ? await db.storeLink.findMany({ where: { targetShop: link.sourceShop }, select: { id: true } }) : [];
    const copiedIntoSource = intoSource.length
      ? (await db.syncedReview.findMany({ where: { linkId: { in: intoSource.map((l) => l.id) } }, select: { targetReviewId: true } })).map((m) => m.targetReviewId)
      : [];
    const originals = source
      ? await db.review.findMany({
        where: { storeId: source.id, status: "approved", productId: { not: null }, ...(copiedIntoSource.length ? { id: { notIn: copiedIntoSource } } : {}) },
        orderBy: { createdAt: "desc" },
        take: MAX_REVIEWS_PER_SYNC,
      })
      : [];

    // Match products by handle.
    const productRows = originals.length
      ? await db.product.findMany({ where: { id: { in: [...new Set(originals.map((r) => r.productId))] } }, select: { id: true, shopifyProductId: true } })
      : [];
    const gidOfProduct = new Map(productRows.map((p) => [p.id, p.shopifyProductId]));
    let handleOf = new Map();
    let targetIdOfHandle = new Map();
    if (productRows.length) {
      handleOf = await handlesFor(await adminFor(link.sourceShop), [...new Set(productRows.map((p) => p.shopifyProductId))]);
      targetIdOfHandle = await idsForHandles(await adminFor(link.targetShop), [...new Set(handleOf.values())]);
    }
    const targetProductIds = new Map(); // target shopify id -> Product row id
    const targetProduct = async (shopifyProductId) => {
      if (!targetProductIds.has(shopifyProductId)) {
        const row = await db.product.upsert({
          where: { storeId_shopifyProductId: { storeId: target.id, shopifyProductId } },
          update: {},
          create: { storeId: target.id, shopifyProductId },
          select: { id: true },
        });
        targetProductIds.set(shopifyProductId, row.id);
      }
      return targetProductIds.get(shopifyProductId);
    };

    const seen = new Set();
    for (const review of originals) {
      const handle = handleOf.get(gidOfProduct.get(review.productId));
      const targetShopifyId = handle && targetIdOfHandle.get(handle);
      if (!targetShopifyId) {
        result.unmatched++;
        continue;
      }
      seen.add(review.id);
      const fields = Object.fromEntries(COPY_FIELDS.map((k) => [k, copyValue(review, k)]));
      const map = mapBySource.get(review.id);
      if (map) {
        const copy = await db.review.findFirst({ where: { id: map.targetReviewId, storeId: target.id } });
        if (copy && changed(copy, review)) {
          await db.review.update({ where: { id: copy.id }, data: fields });
          result.updated++;
        }
        if (copy) continue;
        await db.syncedReview.delete({ where: { id: map.id } }); // copy deleted in the target: copy again
      }
      const copy = await db.review.create({
        data: {
          ...fields,
          storeId: target.id,
          productId: await targetProduct(targetShopifyId),
          email: null,
          status: link.publish ? "approved" : "pending",
          source: "imported",
          createdAt: review.createdAt,
        },
      });
      await db.syncedReview.create({ data: { linkId: link.id, sourceReviewId: review.id, targetReviewId: copy.id } });
      result.copied++;
    }

    // Originals that are gone or unpublished: hide their copies.
    const goneMaps = maps.filter((m) => !seen.has(m.sourceReviewId));
    if (goneMaps.length) {
      const stillThere = new Set((await db.review.findMany({
        where: { id: { in: goneMaps.map((m) => m.sourceReviewId) }, status: "approved" }, select: { id: true },
      })).map((r) => r.id));
      for (const m of goneMaps) {
        if (stillThere.has(m.sourceReviewId)) continue; // product just no longer matches: leave the copy
        const { count } = await db.review.updateMany({
          where: { id: m.targetReviewId, storeId: target.id, status: "approved" },
          data: { status: "rejected", hideReason: "Removed in the linked store" },
        });
        result.hidden += count;
      }
    }
  } catch (error) {
    result.error = error instanceof StoreSyncError ? error.message : "The sync didn't finish. Please try again.";
    if (!(error instanceof StoreSyncError)) console.error("[store-sync]", link.sourceShop, "->", link.targetShop, error?.message);
  }
  await db.storeLink.update({ where: { id: link.id }, data: { lastSyncedAt: now, lastResult: result } });
  // Copies added, changed or hidden: refresh the target store's product ratings.
  if (!result.error) queueRatingSync(link.targetShop, null);
  return result;
}

export async function syncLinksForShop(targetShop, opts) {
  const link = await db.storeLink.findFirst({ where: { id: Number(opts?.id), targetShop } });
  if (!link) throw new StoreSyncError("This link was removed.");
  return syncStoreLink(link, opts);
}

// Daily cron: every link.
export async function syncAllStoreLinks(opts = {}) {
  let links = [];
  try {
    links = await db.storeLink.findMany({});
  } catch {
    return { links: 0, failed: 0 };
  }
  let failed = 0;
  for (const link of links) {
    const r = await syncStoreLink(link, opts);
    if (r.error) failed++;
  }
  return { links: links.length, failed };
}
