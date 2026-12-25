// AI topic heatmap: what customers praise and complain about, per product.
// Uses up to 300 reviews from the last 90 days; one heatmap is kept per
// store and a new one can be made once an hour, to keep AI cost predictable.
import db from "../db.server";
import { AiError, tagReviewTopics } from "./ai.server";
import { aggregateTopics, TOPIC_PERIOD_DAYS } from "./reviewTopics";
import { productTitles, titleFor } from "./productTitles.server";

export const TOPIC_COOLDOWN_MS = 60 * 60 * 1000;
export const TOPIC_MIN_REVIEWS = 5;
const MAX_REVIEWS = 300;

export async function getLatestTopicReport(shop) {
  try {
    return await db.aiTopicReport.findUnique({ where: { shop } });
  } catch {
    return null; // table not created yet (before `prisma db push`)
  }
}

export async function generateTopicReport(shop, storeId, { now = new Date() } = {}) {
  const latest = await getLatestTopicReport(shop);
  if (latest && now.getTime() - new Date(latest.generatedAt).getTime() < TOPIC_COOLDOWN_MS) {
    throw new AiError("A new heatmap can be made once an hour. The latest one is shown below.");
  }
  const since = new Date(now.getTime() - TOPIC_PERIOD_DAYS * 24 * 60 * 60 * 1000);
  const rows = await db.review.findMany({
    where: { storeId, createdAt: { gte: since } },
    select: { id: true, rating: true, title: true, comment: true, productId: true },
    orderBy: { createdAt: "desc" },
    take: MAX_REVIEWS,
  });
  const usable = rows.filter((r) => String(r.comment || "").trim().length >= 3);
  if (usable.length < TOPIC_MIN_REVIEWS) {
    throw new AiError(`A heatmap needs at least ${TOPIC_MIN_REVIEWS} written reviews from the last ${TOPIC_PERIOD_DAYS} days. This store has ${usable.length}.`);
  }

  const productIds = [...new Set(usable.map((r) => r.productId).filter((id) => id != null))];
  const products = productIds.length
    ? await db.product.findMany({ where: { id: { in: productIds } }, select: { id: true, shopifyProductId: true } })
    : [];
  const gidOf = new Map(products.map((p) => [p.id, p.shopifyProductId]));
  const reviews = usable.map((r) => ({ ...r, shopifyProductId: gidOf.get(r.productId) || null }));

  const tags = await tagReviewTopics(reviews, { shop });
  const data = aggregateTopics(reviews, tags);
  const saved = { data, reviewCount: usable.length, periodDays: TOPIC_PERIOD_DAYS, generatedAt: now };
  return db.aiTopicReport.upsert({ where: { shop }, update: saved, create: { shop, ...saved } });
}

// Product ids in a saved report, for one batched title lookup.
export function topicReportProductIds(report) {
  return (report?.data?.rows || []).map((r) => r.shopifyProductId).filter(Boolean);
}

// What the page gets: rows with current product titles.
export function topicReportView(report, titles) {
  if (!report) return null;
  const rows = (report.data?.rows || []).map((row) => ({
    ...row,
    title: row.key === "all" ? "All products" : row.shopifyProductId ? titleFor(titles, row.shopifyProductId) : "Product no longer in your store",
  }));
  return {
    rows,
    tagged: report.data?.tagged || 0,
    reviewCount: report.reviewCount,
    periodDays: report.periodDays,
    generatedAt: report.generatedAt,
  };
}

export async function topicReportWithTitles(admin, report) {
  return topicReportView(report, await productTitles(admin, topicReportProductIds(report)));
}
