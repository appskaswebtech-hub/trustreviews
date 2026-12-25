// GET /app/export-analytics?type=daily|products&range=..&product=..&rating=..&source=..&media=..
// CSV download of the Analytics page, with the same date range and filters.
//   daily    — one row per day (per week for 12 months): the four metrics,
//              plus the same figures for the matching day of the previous period
//   products — every product reviewed in the period, with its rating trend
// Advanced plan only, like the page itself.
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { getAnalytics, normalizeRange, parseAnalyticsFilters } from "../utils/dashboardMetrics.server";
import { ANALYTICS_RANGE_OPTIONS } from "../utils/metricRanges";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import { productTitles, titleFor } from "../utils/productTitles.server";
import { toCSV, csvResponse } from "../utils/csv";
import { dailyRows, productRows } from "../utils/analyticsCsv";

const RANGE_SLUG = { 7: "last-7-days", 30: "last-30-days", 90: "last-90-days", 365: "last-12-months" };
export const loader = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);
  if (!(await hasAdvancedAccess(session.shop))) {
    return new Response("Analytics export is part of the Advanced plan.", { status: 403 });
  }

  const url = new URL(request.url);
  const type = url.searchParams.get("type") === "products" ? "products" : "daily";
  const days = normalizeRange(url.searchParams.get("range"), ANALYTICS_RANGE_OPTIONS);
  const filters = parseAnalyticsFilters(url.searchParams);
  const store = await db.store.findUnique({ where: { shop: session.shop }, select: { id: true } });
  const analytics = await getAnalytics(store ? store.id : -1, { days, filters, allProducts: type === "products" });

  const filename = `analytics-${type}-${RANGE_SLUG[analytics.range]}.csv`;
  if (type === "daily") return csvResponse(toCSV(dailyRows(analytics.series, analytics.bucketDays)), filename);

  const titles = await productTitles(admin, analytics.products.map((p) => p.shopifyProductId));
  return csvResponse(toCSV(productRows(analytics.products, (id) => titleFor(titles, id))), filename);
};
