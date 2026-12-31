// /app/analytics — review analytics for a chosen period: the four overview
// metrics with their graphs, how ratings, statuses and sources split, and
// which products get the most reviews and the lowest ratings. Filters
// (date range, product, rating, source, media) live in the URL.
// Every figure is computed from the store's own reviews; nothing is estimated.
// Polaris web components (Analytics design, December 2026); the graph is
// DailyChart and the bars are plain HTML.
// Advanced plan only: Free stores see the upgrade page and no data is loaded.
import { useState } from "react";
import { useLoaderData, useNavigate, useNavigation, useSearchParams } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import {
  getAnalytics, getReviewedProducts, normalizeRange, parseAnalyticsFilters, getOverviewMetrics,
} from "../utils/dashboardMetrics.server";
import DashboardOverview from "../components/DashboardOverview";
import RatingSummaryCard from "../components/RatingSummaryCard";
import ImprovementReport from "../components/ImprovementReport";
import PageHeader from "../components/PageHeader";
import { getLatestReport } from "../utils/insights.server";
import { ANALYTICS_RANGE_OPTIONS, ANALYTICS_FILTER_KEYS } from "../utils/metricRanges";
import { FILTER_OPTIONS } from "../utils/reviewFilters";
import { BRAND } from "../utils/brand";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import AdvancedPaywall from "../components/AdvancedPaywall";
import TopicHeatmap from "../components/TopicHeatmap";
import AbTests from "../components/AbTests";
import { getAbTests } from "../utils/abTests.server";
import { isAiConfigured } from "../utils/ai.server";
import { getLatestTopicReport, topicReportProductIds, topicReportView } from "../utils/topics.server";
import { getWidgetStats, getWidgetSpeed, SPEED_MIN_SAMPLES } from "../utils/widgetStats.server";
import { productTitles, titleFor } from "../utils/productTitles.server";
import PolarisSelect from "../components/PolarisSelect";
import DailyChart from "../components/DailyChart";
import { CHART_METRICS, pointLabel } from "../components/TrendChart";
import { notify } from "../utils/dialogs";
import { CHART_SCALE, RANGE_LABELS, Trend, chartTitle } from "../components/DashboardOverview";

// Ratings breakdown and the AI improvement report: shown on every plan (they
// were on the old dashboard before the December 2026 redesign).
async function reviewSummary(shop, storeId) {
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [ratingGroups, newThisWeek, insightReport, aiEnabled] = await Promise.all([
    storeId ? db.review.groupBy({ by: ["rating"], where: { storeId, status: "approved" }, _count: { rating: true } }) : [],
    storeId ? db.review.count({ where: { storeId, createdAt: { gte: sevenDaysAgo } } }) : 0,
    getLatestReport(shop).catch(() => null),
    isAiConfigured(shop),
  ]);
  const ratingBreakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  ratingGroups.forEach((g) => { ratingBreakdown[g.rating] = g._count.rating; });
  const approvedCount = Object.values(ratingBreakdown).reduce((a, b) => a + b, 0);
  return { ratingBreakdown, approvedCount, newThisWeek, insightReport, aiEnabled };
}

export async function loader({ request }) {
  const { admin, session } = await authenticate.admin(request);
  if (!(await hasAdvancedAccess(session.shop))) {
    // Free plan: the overview chart, ratings breakdown and AI report stay
    // free (they were on the old dashboard); the rest is behind the paywall.
    const url = new URL(request.url);
    const store = await db.store.findUnique({ where: { shop: session.shop }, select: { id: true } });
    return {
      isPro: false,
      metrics: await getOverviewMetrics(store ? store.id : -1, { days: normalizeRange(url.searchParams.get("range")) }),
      summary: await reviewSummary(session.shop, store?.id),
    };
  }

  const url = new URL(request.url);
  const days = normalizeRange(url.searchParams.get("range"), ANALYTICS_RANGE_OPTIONS);
  const filters = parseAnalyticsFilters(url.searchParams);
  const store = await db.store.findUnique({ where: { shop: session.shop }, select: { id: true } });
  const storeId = store ? store.id : -1;

  const [analytics, reviewed, topicReport, widgetStats, widgetSpeed, abTests] = await Promise.all([
    getAnalytics(storeId, { days, filters }),
    store ? getReviewedProducts(storeId) : [],
    getLatestTopicReport(session.shop),
    getWidgetStats(session.shop, { days }),
    getWidgetSpeed(session.shop, { days }),
    getAbTests(session.shop),
  ]);

  const titles = await productTitles(admin, [
    ...analytics.topProducts.map((p) => p.shopifyProductId),
    ...analytics.lowestRated.map((p) => p.shopifyProductId),
    ...reviewed.map((p) => p.shopifyProductId),
    ...topicReportProductIds(topicReport),
  ]);
  const titleOf = (shopifyProductId) => titleFor(titles, shopifyProductId);
  const withTitle = (p) => ({ ...p, title: titleOf(p.shopifyProductId) });

  return {
    isPro: true,
    summary: await reviewSummary(session.shop, store?.id),
    filters,
    aiEnabled: await isAiConfigured(session.shop),
    topics: topicReportView(topicReport, titles),
    widgetStats,
    widgetSpeed,
    abTests,
    speedMinSamples: SPEED_MIN_SAMPLES,
    products: reviewed
      .map((p) => ({ value: String(p.productId), label: titleOf(p.shopifyProductId) }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    analytics: {
      ...analytics,
      topProducts: analytics.topProducts.map(withTitle),
      lowestRated: analytics.lowestRated.map(withTitle),
    },
  };
}

/* ─────────────────────────────────────────
   POLARIS PIECES (Analytics design, December 2026)
───────────────────────────────────────── */
const row = { direction: "inline", alignItems: "center" };
const Sub = ({ children }) => <s-text color="subdued">{children}</s-text>;
const Strong = ({ children }) => <s-text type="strong">{children}</s-text>;

function Card({ title, note, action, children }) {
  return (
    <s-section accessibilityLabel={title}>
      <s-stack gap="base">
        <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="start">
          <s-stack gap="small-400"><s-heading>{title}</s-heading>{note && <Sub>{note}</Sub>}</s-stack>
          {action || <span />}
        </s-grid>
        {children}
      </s-stack>
    </s-section>
  );
}

// Horizontal bars: one hue, count and share next to each bar.
function Bars({ items, total }) {
  return items.map((item) => {
    const share = total ? (item.count / total) * 100 : 0;
    const pct = Number(share.toFixed(1));
    return (
      <s-grid key={item.label} gridTemplateColumns="100px 1fr 88px" gap="small-200" alignItems="center">
        <s-text>{item.label}</s-text>
        <div role="img" aria-label={`${item.label}: ${item.count} (${pct}%)`} style={{ height: 8, borderRadius: 4, background: "#ebebeb", overflow: "hidden" }}>
          <div style={{ width: `${share}%`, height: 8, background: "#257de0" }} />
        </div>
        <s-stack direction="inline" gap="small-400" justifyContent="end"><Strong>{item.count}</Strong><Sub>({pct}%)</Sub></s-stack>
      </s-grid>
    );
  });
}

// A product's average rating against its own previous period.
function RatingTrend({ product }) {
  const change = product.ratingChange;
  if (change == null) return <Sub>No earlier reviews</Sub>;
  if (change === 0) return <Sub>No change</Sub>;
  const label = `${change > 0 ? "+" : ""}${change.toFixed(1)} from ${product.prevAvgRating.toFixed(1)}`;
  return <s-badge tone={change > 0 ? "success" : "critical"}>{label}</s-badge>;
}

// Change in click rate, in percentage points.
function RateChange({ widget }) {
  if (widget.clickRate == null || widget.prevClickRate == null) return <Sub>No earlier views</Sub>;
  const diff = Math.round((widget.clickRate - widget.prevClickRate) * 10) / 10;
  if (diff === 0) return <Sub>No change</Sub>;
  return <s-badge tone={diff > 0 ? "success" : "critical"}>{`${diff > 0 ? "+" : "−"}${Math.abs(diff)} pts`}</s-badge>;
}

const formatRate = (r) => (r == null ? "–" : `${r}%`);

function WidgetTable({ stats, rangeText }) {
  if (!stats?.available) return <Sub>Widget counting starts after the latest app update is installed.</Sub>;
  if (!stats.widgets.length) {
    return <Sub>No widget views counted in the {rangeText} yet. Counting started with the latest app update, so numbers build up from there.</Sub>;
  }
  const t = stats.totals;
  return (
    <s-table>
      <s-table-header-row>
        <s-table-header listSlot="primary">Widget</s-table-header>
        <s-table-header format="numeric">Views</s-table-header>
        <s-table-header format="numeric">Clicks</s-table-header>
        <s-table-header format="numeric">Click rate</s-table-header>
        <s-table-header>Click rate vs previous period</s-table-header>
      </s-table-header-row>
      <s-table-body>
        {stats.widgets.map((w) => (
          <s-table-row key={w.widgetKey}>
            <s-table-cell>{w.label}</s-table-cell>
            <s-table-cell>{w.views.toLocaleString("en-US")}</s-table-cell>
            <s-table-cell>{w.clicks.toLocaleString("en-US")}</s-table-cell>
            <s-table-cell>{formatRate(w.clickRate)}</s-table-cell>
            <s-table-cell><RateChange widget={w} /></s-table-cell>
          </s-table-row>
        ))}
        {stats.widgets.length > 1 && (
          <s-table-row>
            <s-table-cell><Strong>All widgets</Strong></s-table-cell>
            <s-table-cell><Strong>{t.views.toLocaleString("en-US")}</Strong></s-table-cell>
            <s-table-cell><Strong>{t.clicks.toLocaleString("en-US")}</Strong></s-table-cell>
            <s-table-cell><Strong>{formatRate(t.clickRate)}</Strong></s-table-cell>
            <s-table-cell><RateChange widget={t} /></s-table-cell>
          </s-table-row>
        )}
      </s-table-body>
    </s-table>
  );
}

const VERDICTS = {
  fast: { tone: "success", label: "Fast", text: "Reviews load quickly for your shoppers." },
  ok: { tone: "warning", label: "OK", text: "Reviews load a little slowly for some shoppers." },
  slow: { tone: "critical", label: "Slow", text: "Reviews load slowly for many shoppers. If this stays the same, contact us at apps.kaswebtech@gmail.com and we'll look into it." },
};
const formatMs = (ms) => (ms == null ? "–" : ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`);

function SpeedStat({ label, value, note }) {
  return (
    <s-box background="subdued" borderRadius="base" padding="small-100 base">
      <s-stack gap="small-400">
        <Sub>{label}</Sub>
        <span style={{ fontSize: 22, lineHeight: 1.2, fontWeight: 650 }}>{value}</span>
        {note && <Sub>{note}</Sub>}
      </s-stack>
    </s-box>
  );
}

function SpeedPanel({ speed, minSamples }) {
  if (!speed?.available) return <Sub>Speed checks start after the latest app update is installed.</Sub>;
  const c = speed.current;
  const p = speed.previous;
  if (c.samples < minSamples) {
    return (
      <>
        <Strong>{c.samples} of {minSamples} page views measured</Strong>
        <div
          role="progressbar" aria-label="Page views measured" aria-valuemin={0} aria-valuemax={minSamples} aria-valuenow={c.samples}
          style={{ height: 8, borderRadius: 4, background: "#ebebeb", overflow: "hidden" }}
        >
          <div style={{ width: `${Math.min(100, (c.samples / minSamples) * 100)}%`, height: 8, background: "#257de0" }} />
        </div>
        <Sub>Not enough data yet. Speed is checked on 1 in 10 page views that show a review widget, so this fills in as shoppers visit.</Sub>
      </>
    );
  }
  const v = VERDICTS[speed.verdict];
  const before = p.avgApiMs != null ? `${formatMs(p.avgApiMs)} in the previous period` : "No earlier data";
  return (
    <>
      {v && (
        <s-stack {...row} gap="small-200">
          <s-badge tone={v.tone}>{v.label}</s-badge>
          <s-text>{v.text}</s-text>
        </s-stack>
      )}
      <s-grid gridTemplateColumns="repeat(auto-fit, minmax(220px, 1fr))" gap="small-200">
        <SpeedStat label="Time to load reviews" value={formatMs(c.avgApiMs)} note={`Average per request. ${before}.`} />
        <SpeedStat label="Slow loads (over 1 second)" value={c.slowShare == null ? "–" : `${c.slowShare}%`} note={`Of ${c.requests.toLocaleString("en-US")} review requests measured.`} />
        <SpeedStat
          label="Widget files per page"
          value={c.avgKb == null ? "–" : `${c.avgKb} KB`}
          note={c.avgFileMs == null ? "Not measured yet." : `Loaded in ${formatMs(c.avgFileMs)} on average; often less once cached.`}
        />
      </s-grid>
      <Sub>
        Measured in shoppers&apos; browsers on {c.samples.toLocaleString("en-US")} page views, so it includes their own internet speed.
        Only this app&apos;s widgets are measured, not your theme or other apps.
      </Sub>
    </>
  );
}

function ProductTable({ rows, empty }) {
  if (!rows.length) return <Sub>{empty}</Sub>;
  return (
    <s-table>
      <s-table-header-row>
        <s-table-header listSlot="primary">Product</s-table-header>
        <s-table-header format="numeric">Reviews</s-table-header>
        <s-table-header>Average rating</s-table-header>
        <s-table-header format="numeric">1–2 star reviews</s-table-header>
        <s-table-header>Rating vs previous period</s-table-header>
      </s-table-header-row>
      <s-table-body>
        {rows.map((p) => (
          <s-table-row key={p.productId}>
            <s-table-cell>
              {p.shopifyProductId
                ? <s-link href={`shopify://admin/products/${p.shopifyProductId}`} target="_blank">{p.title}</s-link>
                : p.title}
            </s-table-cell>
            <s-table-cell>{p.count}</s-table-cell>
            <s-table-cell>
              <s-stack {...row} gap="small-400"><s-icon type="star-filled" tone="warning" size="small" /><s-text>{p.avgRating.toFixed(1)} / 5</s-text></s-stack>
            </s-table-cell>
            {/* Numeric column: keep the badge right-aligned under its header, like the numbers. */}
            <s-table-cell>
              <s-stack direction="inline" justifyContent="end">
                {p.low > 0 ? <s-badge tone="critical">{p.low}</s-badge> : <s-text>0</s-text>}
              </s-stack>
            </s-table-cell>
            <s-table-cell><RatingTrend product={p} /></s-table-cell>
          </s-table-row>
        ))}
      </s-table-body>
    </s-table>
  );
}

const FILTER_LABELS = { product: "Product", rating: "Rating", source: "Source", media: "Media" };

export default function AnalyticsPage() {
  const data = useLoaderData();
  if (!data.isPro) {
    return (
      <div style={{ minHeight: "100vh", background: "#F1F1F1", fontFamily: "var(--app-font-family)" }}>
        <FreeOverview data={data} />
        <AdvancedPaywall
          title="Analytics — Advanced Plan"
          description="See how your reviews are doing over time and which products need attention."
          features={[
            "Graphs for reviews, rating, reply rate and media",
            "Comparison with the previous period",
            "Filters by product, rating, source and media",
            "Most reviewed and lowest rated products",
          ]}
          accentColor={BRAND.blue}
        />
      </div>
    );
  }
  return <Analytics data={data} />;
}

function SummaryCards({ summary, isPro }) {
  if (!summary) return null;
  return (
    <s-grid gridTemplateColumns="repeat(auto-fit, minmax(340px, 1fr))" gap="base">
      <RatingSummaryCard approvedCount={summary.approvedCount} ratingBreakdown={summary.ratingBreakdown} newThisWeek={summary.newThisWeek} />
      {summary.approvedCount + summary.newThisWeek > 0 && (
        <ImprovementReport report={summary.insightReport} isPro={isPro} aiEnabled={summary.aiEnabled} />
      )}
    </s-grid>
  );
}

// Free plan: what the old dashboard showed for free, above the paywall.
function FreeOverview({ data }) {
  const [searchParams, setSearchParams] = useSearchParams();
  return (
    <s-page heading="Analytics">
      <s-stack gap="base">
        <DashboardOverview
          metrics={data.metrics}
          onRangeChange={(range) => {
            const next = new URLSearchParams(searchParams);
            if (range === 30) next.delete("range"); else next.set("range", String(range));
            setSearchParams(next, { replace: true, preventScrollReset: true });
          }}
        />
        <SummaryCards summary={data.summary} isPro={false} />
      </s-stack>
    </s-page>
  );
}

function Analytics({ data }) {
  const { analytics: a, filters, products } = data;
  const [searchParams, setSearchParams] = useSearchParams();
  const navigation = useNavigation();
  const navigate = useNavigate();
  const [metric, setMetric] = useState("count");
  const [showTable, setShowTable] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  // Tab in the URL (?view=products) so the back button and links keep it.
  const view = ["products", "widgets"].includes(searchParams.get("view")) ? searchParams.get("view") : "overview";
  const setView = (id) => setParam("view", id, "overview");
  const rangeText = (RANGE_LABELS[a.range] || "").toLowerCase();
  const total = a.current.collected;
  const activeFilters = ANALYTICS_FILTER_KEYS.filter((k) => filters[k]).length;
  const loading = navigation.state === "loading" && navigation.location?.pathname === "/app/analytics";

  const setParam = (key, value, fallback = "") => {
    const next = new URLSearchParams(searchParams);
    if (!value || value === fallback) next.delete(key); else next.set(key, value);
    setSearchParams(next, { replace: true, preventScrollReset: true });
  };
  const clearFilters = () => {
    const next = new URLSearchParams(searchParams);
    for (const k of ANALYTICS_FILTER_KEYS) next.delete(k);
    setSearchParams(next, { replace: true, preventScrollReset: true });
  };

  // "Export CSV": downloads use the page's range and filters.
  const download = async (type) => {
    setExporting(true);
    try {
      const params = new URLSearchParams(searchParams);
      params.set("type", type);
      const res = await fetch(`/app/export-analytics?${params.toString()}`);
      if (!res.ok) throw new Error("export failed");
      const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "")?.[1] || `analytics-${type}.csv`;
      const blob = await res.blob();
      Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name }).click();
      notify("Export downloaded");
    } catch {
      notify("Export failed. Please try again.", { isError: true });
    } finally {
      setExporting(false);
    }
  };

  const options = {
    product: [{ value: "", label: "All products" }, ...products],
    rating: FILTER_OPTIONS.rating,
    source: FILTER_OPTIONS.source,
    media: FILTER_OPTIONS.media,
  };
  // A product picked in the URL but no longer in the list still has an option.
  if (filters.product && !products.some((p) => p.value === filters.product)) {
    options.product.push({ value: filters.product, label: "Selected product" });
  }

  // The four numbers; each one switches the graph.
  const cur = a.current;
  const vs = " vs previous period";
  const tiles = [
    { id: "count", value: String(cur.collected), note: `In the ${rangeText}`, change: <Trend value={a.change.collected} suffix={vs} /> },
    {
      id: "avgRating",
      value: cur.avgRating != null ? `${cur.avgRating.toFixed(1)} / 5` : "–",
      note: cur.approved ? `From ${cur.approved} published review${cur.approved === 1 ? "" : "s"}` : "No published reviews in this period",
      change: cur.avgRating != null ? <Trend value={a.change.avgRating} unit="" suffix={vs} /> : null,
    },
    {
      id: "replyRate",
      value: cur.replyRate != null ? `${cur.replyRate}%` : "–",
      note: cur.approved ? `${cur.replied} of ${cur.approved} have a reply` : "Nothing to reply to yet",
      change: cur.replyRate != null ? <Trend value={a.change.replyRate} unit=" pts" suffix={vs} /> : null,
    },
    {
      id: "mediaRate",
      value: cur.mediaRate != null ? `${cur.mediaRate}%` : "–",
      note: cur.collected ? `${cur.withMedia} of ${cur.collected} reviews` : "No reviews in this period",
      change: cur.mediaRate != null ? <Trend value={a.change.mediaRate} unit=" pts" suffix={vs} /> : null,
    },
  ];

  const def = CHART_METRICS[metric] || CHART_METRICS.count;
  const points = a.series.map((p) => ({ label: pointLabel(p), value: p[def.key] ?? null, previous: p[def.prevKey] ?? null }));
  const read = (v) => (v == null ? "No data" : def.format(v));
  const hasChartData = a.current.collected || a.previous.collected;

  // "What to do next": picked from this page's numbers. Each button opens the
  // dashboard's review list with the matching filters.
  const dateFilter = [7, 30, 90, 365].includes(a.range) ? `&date=${a.range}` : "";
  const low = (a.ratings[1] || 0) + (a.ratings[2] || 0) + (a.ratings[3] || 0);
  const nextSteps = [];
  if (cur.approved > 0 && cur.replied < cur.approved) {
    nextSteps.push({
      id: "reply", title: "Reply to your reviews",
      text: `${cur.replied} of ${cur.approved} published review${cur.approved === 1 ? "" : "s"} have a reply.`,
      button: "See reviews without a reply", to: `/app/reviews?tab=approved&replied=no${dateFilter}`,
    });
  }
  if (low > 0) {
    nextSteps.push({
      id: "low", title: "Look at low ratings",
      text: `${low} review${low === 1 ? " has" : "s have"} 1 to 3 stars.`,
      button: "See 1–3 star reviews", to: `/app/reviews?rating=low${dateFilter}`,
    });
  }
  if (a.statuses.pending > 0) {
    nextSteps.push({
      id: "pending", title: "Reviews are waiting",
      text: `${a.statuses.pending} review${a.statuses.pending === 1 ? " is" : "s are"} waiting for your OK.`,
      button: "See waiting reviews", to: `/app/reviews?tab=pending${dateFilter}`,
    });
  }

  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "products", label: "Products" },
    { id: "widgets", label: "Widgets" },
  ];

  return (
    <s-page>
      <s-menu id="analytics-export" accessibilityLabel="Export CSV">
        <s-button onClick={() => download("daily")}>Figures over time</s-button>
        <s-button onClick={() => download("products")}>Products</s-button>
      </s-menu>

      <div style={{ opacity: loading ? 0.6 : 1, transition: "opacity .15s" }}>
        <s-stack gap="base">
          <PageHeader title="Analytics">
            <div style={{ minWidth: 150 }}>
              <PolarisSelect
                label="Period"
                hideLabel
                value={String(a.range)}
                options={ANALYTICS_RANGE_OPTIONS.map((v) => ({ value: String(v), label: RANGE_LABELS[v] }))}
                onChange={(v) => setParam("range", v, "30")}
              />
            </div>
            <s-button onClick={() => setShowFilters((v) => !v)}>{activeFilters ? `Filters (${activeFilters})` : "Filters"}</s-button>
            <s-button commandFor="analytics-export" disabled={exporting ? "" : undefined}>{exporting ? "Exporting…" : "Export"}</s-button>
          </PageHeader>

          <div className="tr-atabs" role="tablist" aria-label="Analytics sections">
            {tabs.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={view === t.id}
                className={view === t.id ? "is-on" : undefined} onClick={() => setView(t.id)}>
                {t.label}
              </button>
            ))}
          </div>

          {(showFilters || activeFilters > 0) && (
            <s-section accessibilityLabel="Filters">
              <s-stack gap="base">
                <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="center">
                  <Sub>How your reviews are doing, compared with the period before. Based on your own reviews only.</Sub>
                  {activeFilters > 0 ? <s-button variant="tertiary" onClick={clearFilters}>Clear filters</s-button> : <span />}
                </s-grid>
                <s-grid gridTemplateColumns="repeat(auto-fit, minmax(150px, 1fr))" gap="small-200">
                  {ANALYTICS_FILTER_KEYS.map((key) => (
                    <PolarisSelect key={key} label={FILTER_LABELS[key]} value={filters[key] || ""} options={options[key]} onChange={(v) => setParam(key, v)} />
                  ))}
                </s-grid>
                {activeFilters > 0 && (
                  <Sub>{`${total} review${total === 1 ? "" : "s"} in the ${rangeText} match ${activeFilters} filter${activeFilters === 1 ? "" : "s"}`}</Sub>
                )}
              </s-stack>
            </s-section>
          )}

          {view === "overview" && (
            <>
              <s-section accessibilityLabel="Numbers">
                <s-grid gridTemplateColumns="repeat(auto-fit, minmax(170px, 1fr))" gap="small-200" alignItems="start">
                  {tiles.map((m) => (
                    <s-clickable
                      key={m.id} padding="small-100 base" borderRadius="base"
                      background={metric === m.id ? "subdued" : "transparent"}
                      accessibilityLabel={`Show ${CHART_METRICS[m.id].label} in the chart`}
                      onClick={() => setMetric(m.id)}
                    >
                      <s-stack gap="small-400">
                        <Sub>{CHART_METRICS[m.id].label}</Sub>
                        <span style={{ fontSize: 28, lineHeight: 1.2, fontWeight: 700 }}>{m.value}</span>
                        {m.note && <Sub>{m.note}</Sub>}
                        {m.change}
                      </s-stack>
                    </s-clickable>
                  ))}
                </s-grid>
              </s-section>

              {/* The graph stays the current one (DailyChart). */}
              <s-section accessibilityLabel="Graph">
                <s-stack gap="base">
                  {hasChartData ? (
                    <>
                      <DailyChart title={chartTitle(metric, a.bucketDays)} points={points} format={def.format} {...CHART_SCALE[metric]} />
                      <s-stack {...row} justifyContent="end">
                        <s-button variant="tertiary" onClick={() => setShowTable((v) => !v)}>{showTable ? "Hide table" : "Show as table"}</s-button>
                      </s-stack>
                      {showTable && (
                        <div style={{ maxHeight: 280, overflow: "auto" }}>
                          <s-table>
                            <s-table-header-row>
                              <s-table-header listSlot="primary">Date</s-table-header>
                              <s-table-header>This period</s-table-header>
                              <s-table-header>Previous period</s-table-header>
                            </s-table-header-row>
                            <s-table-body>
                              {[...points].reverse().map((p) => (
                                <s-table-row key={p.label}>
                                  <s-table-cell>{p.label}</s-table-cell>
                                  <s-table-cell>{read(p.value)}</s-table-cell>
                                  <s-table-cell>{read(p.previous)}</s-table-cell>
                                </s-table-row>
                              ))}
                            </s-table-body>
                          </s-table>
                        </div>
                      )}
                    </>
                  ) : (
                    <Sub>
                      {activeFilters ? "No reviews match these filters in the " : "No reviews in the "}
                      {rangeText}. Try a longer date range{activeFilters ? " or clear the filters" : ""}.
                    </Sub>
                  )}
                  {a.truncated && (
                    <s-banner tone="info">This store has a very large number of reviews; the figures use the most recent 50,000.</s-banner>
                  )}
                </s-stack>
              </s-section>

              <s-grid gridTemplateColumns="repeat(auto-fit, minmax(340px, 1fr))" gap="base">
                <Card title="Ratings" note={`All ${total} review${total === 1 ? "" : "s"} in the ${rangeText}, whatever their status.`}>
                  <Bars total={total} items={[5, 4, 3, 2, 1].map((n) => ({ label: `${n} star${n === 1 ? "" : "s"}`, count: a.ratings[n] || 0 }))} />
                </Card>
                {data.summary && (
                  <ImprovementReport report={data.summary.insightReport} isPro aiEnabled={data.summary.aiEnabled} />
                )}
              </s-grid>

              {nextSteps.length > 0 && (
                <Card title="What to do next" note="Picked from the numbers on this page.">
                  {nextSteps.map((n, i) => (
                    <s-stack key={n.id} gap="base">
                      {i > 0 && <s-divider />}
                      <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="center">
                        <s-stack><Strong>{n.title}</Strong><Sub>{n.text}</Sub></s-stack>
                        <s-button onClick={() => navigate(n.to)}>{n.button}</s-button>
                      </s-grid>
                    </s-stack>
                  ))}
                </Card>
              )}

              {total > 0 && (
                <Card title="Status and source" note="Whether the reviews are showing, and where they came from.">
                  <Bars total={total} items={[
                    { label: "Published", count: a.statuses.approved },
                    { label: "Waiting", count: a.statuses.pending },
                    { label: "Hidden", count: a.statuses.rejected },
                  ]} />
                  <s-divider />
                  <Bars total={total} items={[
                    { label: "From your store", count: a.sources.storefront },
                    { label: "Imported", count: a.sources.imported },
                  ]} />
                </Card>
              )}
            </>
          )}

          {view === "products" && (
            <>
              {filters.product ? (
                <s-section><Sub>A product filter is on. Clear it to compare all your products.</Sub></s-section>
              ) : (
                <>
                  <Card
                    title="Most reviewed products"
                    note={`Top ${a.topProducts.length} by reviews in the ${rangeText}.${a.unassigned > 0 ? ` ${a.unassigned} review${a.unassigned === 1 ? " is" : "s are"} not linked to a product.` : ""}`}
                  >
                    <ProductTable rows={a.topProducts} empty="No reviews are linked to products in this period." />
                  </Card>
                  <Card
                    title="Lowest rated products"
                    note={`Products averaging under 4 stars, with at least 3 reviews in the ${rangeText}. Lowest first; worth a look for quality or description issues.`}
                  >
                    <ProductTable rows={a.lowestRated} empty="No product with 3 or more reviews averages under 4 stars in this period." />
                  </Card>
                </>
              )}
              <Card
                title="What customers talk about"
                note="AI reads your reviews from the last 90 days and sorts what they say into topics, per product: red where customers complain, blue where they praise."
              >
                <TopicHeatmap report={data.topics} aiEnabled={data.aiEnabled} />
              </Card>
            </>
          )}

          {view === "widgets" && (
            <>
              <Card
                title="Widget performance"
                note={`How often shoppers saw each review widget on your store in the ${rangeText}, and how often they clicked something in it. Counted anonymously, once per page view; not affected by the filters above.`}
              >
                <WidgetTable stats={data.widgetStats} rangeText={rangeText} />
              </Card>
              <Card title="Design tests (A/B)" note="Show half of your shoppers a different design for a widget, and keep the one that gets more clicks.">
                <AbTests tests={data.abTests} />
              </Card>
              <Card title="Speed on your store" note={`What Trust Reviews adds to your store's page load in the ${rangeText}.`}>
                <SpeedPanel speed={data.widgetSpeed} minSamples={data.speedMinSamples} />
              </Card>
            </>
          )}

          <s-stack {...row} justifyContent="center" gap="small-300">
            <Sub>Need help setting up?</Sub>
            <s-link href="/how-to-install-widgets" target="_blank">How to install widgets</s-link>
          </s-stack>
        </s-stack>
      </div>
      <style>{`
        .tr-atabs{display:flex;gap:4px;flex-wrap:wrap}
        .tr-atabs button{border:0;background:none;padding:7px 14px;border-radius:8px;font:inherit;font-size:14px;font-weight:600;color:#303030;cursor:pointer}
        .tr-atabs button:hover{background:#e3e3e3}
        .tr-atabs button.is-on{background:#fff;box-shadow:0 1px 0 rgba(26,26,26,.07),0 0 0 1px rgba(26,26,26,.06)}
      `}</style>
    </s-page>
  );
}
