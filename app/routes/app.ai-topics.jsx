// POST /app/ai-topics — makes a new AI topic heatmap for the Analytics
// page. Advanced plan only.
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import { AiError } from "../utils/ai.server";
import { generateTopicReport, topicReportWithTitles } from "../utils/topics.server";

export async function action({ request }) {
  const { admin, session } = await authenticate.admin(request);
  if (!(await hasAdvancedAccess(session.shop))) {
    return { ok: false, message: "The topic heatmap is part of the Advanced plan." };
  }
  const store = await db.store.findUnique({ where: { shop: session.shop }, select: { id: true } });
  if (!store) return { ok: false, message: "There are no reviews yet." };
  try {
    const report = await generateTopicReport(session.shop, store.id);
    return { ok: true, message: "Heatmap ready", report: await topicReportWithTitles(admin, report) };
  } catch (error) {
    if (error instanceof AiError) return { ok: false, message: error.message };
    console.error("[ai-topics]", error);
    return { ok: false, message: "The heatmap could not be made. Please try again." };
  }
}

export function loader() {
  return new Response(null, { status: 405 });
}
