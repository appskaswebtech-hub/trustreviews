// app/utils/dashboardMetrics.server.js
// Numbers for the dashboard "Overview" and "Setup guide". Everything is read
// from the store's own reviews: no estimated, sample or invented figures.
import db from "../db.server";
import { buildReviewWhere, parseReviewFilters } from "./reviewFilters";
import { isUntouchedWidgetRow } from "./happyPageDefaults";

import { RANGE_OPTIONS, ANALYTICS_RANGE_OPTIONS } from "./metricRanges";

export { RANGE_OPTIONS, ANALYTICS_RANGE_OPTIONS };
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_ROWS = 50_000; // safety cap for very large stores

export function normalizeRange(value, options = RANGE_OPTIONS) {
  const n = Number(value);
  return options.includes(n) ? n : 30;
}

// Percent change, one decimal. null when there is nothing to compare with.
export function percentChange(current, previous) {
  if (!previous) return current ? null : 0;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

const round1 = (n) => Math.round(n * 10) / 10;
const dayKey = (date) => new Date(date).toISOString().slice(0, 10);

function summarize(rows) {
  const approved = rows.filter((r) => r.status === "approved");
  const replied = approved.filter((r) => r.reply && String(r.reply).trim());
  const withMedia = rows.filter((r) => r.mediaUrl);
  return {
    collected: rows.length,
    approved: approved.length,
    avgRating: approved.length ? round1(approved.reduce((s, r) => s + r.rating, 0) / approved.length) : null,
    replied: replied.length,
    replyRate: approved.length ? round1((replied.length / approved.length) * 100) : null,
    withMedia: withMedia.length,
    mediaRate: rows.length ? round1((withMedia.length / rows.length) * 100) : null,
  };
}

// Reviews of the current period (last `range` days up to `now`) and of the
// `range` days before it.
// `match` narrows the reviews (Analytics filters); it never sets createdAt.
async function loadPeriods(storeId, range, now, select, match = {}) {
  const end = new Date(now);
  const start = new Date(end.getTime() - range * DAY_MS);
  const prevStart = new Date(start.getTime() - range * DAY_MS);
  const rows = await db.review.findMany({
    where: { ...match, storeId, createdAt: { gte: prevStart, lte: end } },
    select: { createdAt: true, rating: true, status: true, reply: true, mediaUrl: true, ...select },
    take: MAX_ROWS,
  });
  return {
    end,
    current: rows.filter((r) => new Date(r.createdAt) >= start),
    previous: rows.filter((r) => new Date(r.createdAt) < start),
    truncated: rows.length >= MAX_ROWS,
  };
}

// One point per UTC day (or per week when bucketDays is 7), oldest first.
// Each point carries the four overview metrics for that day and the same
// metrics for the matching day of the previous period ("prev*"). Rates are
// null on days without reviews to base them on.
export function buildSeries(current, previous, { end, range, bucketDays = 1 }) {
  const keys = [];
  for (let i = range - 1; i >= 0; i -= 1) keys.push(dayKey(new Date(end.getTime() - i * DAY_MS)));
  const index = new Map(keys.map((k, i) => [k, i]));
  const cur = keys.map(() => []);
  const prev = keys.map(() => []);
  for (const r of current) {
    const i = index.get(dayKey(r.createdAt));
    if (i != null) cur[i].push(r);
  }
  for (const r of previous) {
    const i = index.get(dayKey(new Date(new Date(r.createdAt).getTime() + range * DAY_MS)));
    if (i != null) prev[i].push(r);
  }

  // Group from the newest day back, so the latest point is a full bucket.
  const groups = [];
  for (let last = keys.length - 1; last >= 0; last -= bucketDays) {
    const first = Math.max(0, last - bucketDays + 1);
    groups.unshift([first, last]);
  }
  return groups.map(([first, last]) => {
    const c = summarize(cur.slice(first, last + 1).flat());
    const p = summarize(prev.slice(first, last + 1).flat());
    return {
      date: keys[first],
      ...(last !== first ? { endDate: keys[last] } : {}),
      count: c.collected,
      avgRating: c.avgRating,
      replyRate: c.replyRate,
      mediaRate: c.mediaRate,
      prevCount: p.collected,
      prevAvgRating: p.avgRating,
      prevReplyRate: p.replyRate,
      prevMediaRate: p.mediaRate,
    };
  });
}

function compare(cur, prev) {
  return {
    collected: percentChange(cur.collected, prev.collected),
    avgRating: cur.avgRating != null && prev.avgRating != null ? round1(cur.avgRating - prev.avgRating) : null,
    replyRate: cur.replyRate != null && prev.replyRate != null ? round1(cur.replyRate - prev.replyRate) : null,
    mediaRate: cur.mediaRate != null && prev.mediaRate != null ? round1(cur.mediaRate - prev.mediaRate) : null,
  };
}

// Dashboard "Overview": the period's metrics, the change against the period
// before it, and a daily series for the graph.
export async function getOverviewMetrics(storeId, { days = 30, now = new Date(), rangeOptions = RANGE_OPTIONS } = {}) {
  const range = normalizeRange(days, rangeOptions);
  const { end, current, previous, truncated } = await loadPeriods(storeId, range, now);
  const cur = summarize(current);
  const prev = summarize(previous);
  const bucketDays = range > 90 ? 7 : 1;
  return {
    range,
    bucketDays,
    current: cur,
    previous: prev,
    change: compare(cur, prev),
    series: buildSeries(current, previous, { end, range, bucketDays }),
    truncated,
  };
}

// Analytics filters from URL params: rating / source / media use the same
// values as the review list; product is a local Product id.
export function parseAnalyticsFilters(params) {
  const get = (k) => (typeof params?.get === "function" ? params.get(k) : params?.[k]);
  const { rating, source, media } = parseReviewFilters(params);
  const out = {};
  const product = String(get("product") ?? "");
  if (/^\d{1,10}$/.test(product) && Number(product) > 0) out.product = product;
  if (rating) out.rating = rating;
  if (source) out.source = source;
  if (media) out.media = media;
  return out;
}

function analyticsWhere(filters) {
  const where = buildReviewWhere(0, { filters: { rating: filters.rating, source: filters.source, media: filters.media } });
  delete where.storeId;
  if (filters.product) where.productId = Number(filters.product);
  return where;
}

// Analytics page: everything in the overview plus breakdowns of the current
// period. Product titles are added by the route (they come from Shopify).
// Per-product review count, average rating and 1-2 star count.
function productStats(rows) {
  const byProduct = new Map();
  for (const r of rows) {
    if (!r.productId) continue;
    const p = byProduct.get(r.productId) || { count: 0, ratingSum: 0, low: 0 };
    p.count += 1;
    p.ratingSum += r.rating;
    if (r.rating <= 2) p.low += 1;
    byProduct.set(r.productId, p);
  }
  return byProduct;
}

// With allProducts, every product reviewed in the period is returned as
// `products` (for the CSV export); otherwise only the two short lists.
export async function getAnalytics(storeId, { days = 30, now = new Date(), filters = {}, allProducts = false } = {}) {
  const range = normalizeRange(days, ANALYTICS_RANGE_OPTIONS);
  const { end, current, previous, truncated } = await loadPeriods(storeId, range, now, {
    source: true,
    productId: true,
  }, analyticsWhere(filters));
  const cur = summarize(current);
  const prev = summarize(previous);
  const bucketDays = range > 90 ? 7 : 1;

  const ratings = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  const statuses = { approved: 0, pending: 0, rejected: 0 };
  const sources = { storefront: 0, imported: 0 };
  for (const r of current) {
    if (ratings[r.rating] != null) ratings[r.rating] += 1;
    if (statuses[r.status] != null) statuses[r.status] += 1;
    sources[r.source === "imported" ? "imported" : "storefront"] += 1;
  }

  // Trend: the product's average rating against its own average in the
  // previous period (null when it had no reviews then).
  const prevByProduct = productStats(previous);
  const products = [...productStats(current).entries()].map(([productId, p]) => {
    const before = prevByProduct.get(productId);
    const avgRating = round1(p.ratingSum / p.count);
    const prevAvgRating = before ? round1(before.ratingSum / before.count) : null;
    return {
      productId,
      count: p.count,
      avgRating,
      low: p.low,
      prevCount: before ? before.count : 0,
      prevAvgRating,
      ratingChange: prevAvgRating == null ? null : round1(avgRating - prevAvgRating),
    };
  });
  const topProducts = [...products]
    .sort((a, b) => b.count - a.count || b.avgRating - a.avgRating || a.productId - b.productId)
    .slice(0, 10);
  // Lowest rated: under 4 stars, with at least 3 reviews so one bad review
  // doesn't top the list.
  const lowestRated = products
    .filter((p) => p.count >= 3 && p.avgRating < 4)
    .sort((a, b) => a.avgRating - b.avgRating || b.count - a.count || a.productId - b.productId)
    .slice(0, 5);

  const everyProduct = allProducts
    ? [...products].sort((a, b) => b.count - a.count || b.avgRating - a.avgRating || a.productId - b.productId)
    : [];
  const ids = [...new Set([...topProducts, ...lowestRated, ...everyProduct].map((p) => p.productId))];
  const rows = ids.length
    ? await db.product.findMany({ where: { id: { in: ids } }, select: { id: true, shopifyProductId: true } })
    : [];
  const shopifyIds = new Map(rows.map((r) => [r.id, r.shopifyProductId]));
  const withShopifyId = (p) => ({ ...p, shopifyProductId: shopifyIds.get(p.productId) || null });

  return {
    range,
    bucketDays,
    current: cur,
    previous: prev,
    change: compare(cur, prev),
    series: buildSeries(current, previous, { end, range, bucketDays }),
    ratings,
    statuses,
    sources,
    unassigned: current.filter((r) => !r.productId).length,
    topProducts: topProducts.map(withShopifyId),
    lowestRated: lowestRated.map(withShopifyId),
    ...(allProducts ? { products: everyProduct.map(withShopifyId) } : {}),
    truncated,
  };
}

// Products that have reviews, most reviewed first (for the product filter).
export async function getReviewedProducts(storeId, { limit = 250 } = {}) {
  const groups = await db.review
    .groupBy({ by: ["productId"], where: { storeId, productId: { not: null } }, _count: { productId: true } })
    .catch(() => []);
  const top = groups
    .filter((g) => g.productId)
    .sort((a, b) => (b._count?.productId || 0) - (a._count?.productId || 0) || a.productId - b.productId)
    .slice(0, limit);
  if (!top.length) return [];
  const rows = await db.product.findMany({
    where: { storeId, id: { in: top.map((g) => g.productId) } },
    select: { id: true, shopifyProductId: true },
  });
  const byId = new Map(rows.map((r) => [r.id, r.shopifyProductId]));
  return top
    .filter((g) => byId.has(g.productId))
    .map((g) => ({ productId: g.productId, shopifyProductId: byId.get(g.productId), count: g._count?.productId || 0 }));
}

// Setup steps the server can check. The theme steps (app embed, widget
// block) come from /app/theme-status in the browser.
export async function getSetupFacts(shop, storeId) {
  const [reviewCount, repliedCount, widgets] = await Promise.all([
    storeId ? db.review.count({ where: { storeId } }) : 0,
    storeId ? db.review.count({ where: { storeId, reply: { not: null } } }) : 0,
    db.widget.findMany({ where: { shop }, select: { createdAt: true, updatedAt: true } }).catch(() => []),
  ]);
  return {
    hasReviews: reviewCount > 0,
    hasReply: repliedCount > 0,
    customized: widgets.some((w) => !isUntouchedWidgetRow(w)),
  };
}
