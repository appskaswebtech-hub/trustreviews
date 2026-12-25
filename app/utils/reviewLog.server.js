// app/utils/reviewLog.server.js
// Moderation log / edit history (ReviewEvent). Writing the log must never
// break moderation itself: if the table is missing (prisma db push not run
// yet) the action still succeeds and the log is skipped.
import db from "../db.server";

const MAX_TEXT = 20_000;
const BULK_LOG_LIMIT = 5_000;
const clip = (v) => (v == null ? null : String(v).slice(0, MAX_TEXT));

export async function logReviewEvents(entries) {
  const data = (entries || [])
    .filter((e) => e && Number.isFinite(Number(e.reviewId)) && e.action)
    .slice(0, BULK_LOG_LIMIT)
    .map((e) => ({
      reviewId: Number(e.reviewId),
      action: String(e.action),
      before: clip(e.before),
      after: clip(e.after),
      note: e.note ? String(e.note).slice(0, 190) : null,
    }));
  if (!data.length) return 0;
  try {
    const result = await db.reviewEvent.createMany({ data });
    return result?.count ?? data.length;
  } catch (error) {
    console.warn("[review-log] skipped:", error?.message || error);
    return 0;
  }
}

export async function logReviewEvent(reviewId, action, extra = {}) {
  return logReviewEvents([{ reviewId, action, ...extra }]);
}

export async function getReviewEvents(reviewId, limit = 50) {
  try {
    return await db.reviewEvent.findMany({ where: { reviewId }, orderBy: { createdAt: "desc" }, take: limit });
  } catch {
    return [];
  }
}

// Ids of the reviews a bulk "all pages" action is about to change, so each
// one gets a log entry. Capped: a store-wide change logs the first 5,000.
export async function idsForWhere(where) {
  try {
    const rows = await db.review.findMany({ where, select: { id: true }, take: BULK_LOG_LIMIT });
    return rows.map((r) => r.id);
  } catch {
    return [];
  }
}
