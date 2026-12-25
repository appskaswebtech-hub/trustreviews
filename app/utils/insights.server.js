// app/utils/insights.server.js
// AI improvement report: the store's 1-3 star reviews from the last 90 days,
// grouped by Claude into action items. One report is kept per store and a
// new one can be made once an hour, to keep AI cost predictable.
import db from "../db.server";
import { AiError, improvementReport } from "./ai.server";

export const REPORT_PERIOD_DAYS = 90;
export const REPORT_COOLDOWN_MS = 60 * 60 * 1000;
export const REPORT_MIN_REVIEWS = 3;
const MAX_REVIEWS = 200;

export async function getLatestReport(shop) {
  try {
    return await db.aiInsightReport.findUnique({ where: { shop } });
  } catch {
    return null; // table not created yet
  }
}

export async function generateImprovementReport(shop, storeId, { now = new Date(), storeName } = {}) {
  const latest = await getLatestReport(shop);
  if (latest && now.getTime() - new Date(latest.generatedAt).getTime() < REPORT_COOLDOWN_MS) {
    throw new AiError("A new report can be made once an hour. The latest one is shown below.");
  }
  const since = new Date(now.getTime() - REPORT_PERIOD_DAYS * 24 * 60 * 60 * 1000);
  const reviews = await db.review.findMany({
    where: { storeId, rating: { lte: 3 }, createdAt: { gte: since } },
    select: { rating: true, comment: true },
    orderBy: { createdAt: "desc" },
    take: MAX_REVIEWS,
  });
  const usable = reviews.filter((r) => String(r.comment || "").trim().length >= 3);
  if (usable.length < REPORT_MIN_REVIEWS) {
    throw new AiError(`A report needs at least ${REPORT_MIN_REVIEWS} reviews rated 1 to 3 stars from the last ${REPORT_PERIOD_DAYS} days. This store has ${usable.length}.`);
  }
  const items = await improvementReport({ shop, reviews: usable, storeName });
  const data = { items, reviewCount: usable.length, periodDays: REPORT_PERIOD_DAYS, generatedAt: now };
  return db.aiInsightReport.upsert({ where: { shop }, update: data, create: { shop, ...data } });
}
