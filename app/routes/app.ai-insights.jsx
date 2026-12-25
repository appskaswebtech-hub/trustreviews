// POST /app/ai-insights — makes a new AI improvement report for the
// dashboard. Advanced plan only.
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import { AiError } from "../utils/ai.server";
import { generateImprovementReport } from "../utils/insights.server";

export async function action({ request }) {
  const { session } = await authenticate.admin(request);
  if (!(await hasAdvancedAccess(session.shop))) {
    return { ok: false, message: "AI reports are part of the Advanced plan." };
  }
  const store = await db.store.findUnique({ where: { shop: session.shop }, select: { id: true } });
  if (!store) return { ok: false, message: "There are no reviews yet." };
  try {
    const report = await generateImprovementReport(session.shop, store.id, { storeName: session.shop.replace(".myshopify.com", "") });
    return { ok: true, message: "Report ready", report };
  } catch (error) {
    if (error instanceof AiError) return { ok: false, message: error.message };
    console.error("[ai-insights]", error);
    return { ok: false, message: "The report could not be made. Please try again." };
  }
}

export function loader() {
  return new Response(null, { status: 405 });
}
