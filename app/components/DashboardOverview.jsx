// app/components/DashboardOverview.jsx
// Dashboard "Overview": four review metrics for the chosen period compared
// with the period before it. Picking a metric shows its graph over time
// (DailyChart). Polaris web components around the animated chart.
// All numbers are the store's own data (utils/dashboardMetrics.server.js).
import { useState } from "react";
import PolarisSelect from "./PolarisSelect";
import { CHART_METRICS, pointLabel } from "./TrendChart";
import DailyChart from "./DailyChart";

// Fixed scales for DailyChart; the rating axis shows plain 0 to 5.
export const CHART_SCALE = { count: {}, avgRating: { max: 5, step: 1, axisFormat: String }, replyRate: { max: 100, step: 25 }, mediaRate: { max: 100, step: 25 } };

export const RANGE_LABELS = { 7: "Last 7 days", 30: "Last 30 days", 90: "Last 90 days", 365: "Last 12 months" };

export function Trend({ value, unit = "%", suffix = "" }) {
  if (value == null) return <s-text color="subdued">No earlier data</s-text>;
  if (value === 0) return <s-text color="subdued">No change{suffix}</s-text>;
  const up = value > 0;
  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
      <s-badge tone={up ? "success" : "critical"}>{`${up ? "+" : ""}${value}${unit}`}</s-badge>
      <s-text color="subdued">{suffix.trim()}</s-text>
    </span>
  );
}

// A metric box that is also the switch for the graph below it.
function MetricTile({ label, value, detail, trend, selected, onSelect }) {
  return (
    <s-clickable
      padding="small-100 base"
      borderRadius="base"
      background={selected ? "subdued" : "transparent"}
      accessibilityLabel={`${label}: ${value}${selected ? " (shown in the graph)" : ". Show in the graph"}`}
      onClick={onSelect}
    >
      <s-stack gap="small-400">
        <s-text color="subdued">{label}</s-text>
        <s-text type="strong">{value}</s-text>
        {detail && <s-text color="subdued">{detail}</s-text>}
        {trend}
      </s-stack>
    </s-clickable>
  );
}

// The four tiles, shared with the Analytics page.
export function MetricTiles({ metrics, selected, onSelect }) {
  const { current: cur, change } = metrics;
  const vs = " vs previous period";
  const tiles = [
    {
      key: "count",
      value: String(cur.collected),
      trend: <Trend value={change.collected} suffix={vs} />,
    },
    {
      key: "avgRating",
      value: cur.avgRating != null ? `${cur.avgRating.toFixed(1)} / 5` : "–",
      detail: cur.approved ? `From ${cur.approved} published review${cur.approved === 1 ? "" : "s"}` : "No published reviews in this period",
      trend: cur.avgRating != null ? <Trend value={change.avgRating} unit="" suffix={vs} /> : null,
    },
    {
      key: "replyRate",
      value: cur.replyRate != null ? `${cur.replyRate}%` : "–",
      detail: cur.approved ? `${cur.replied} of ${cur.approved} published reviews have a reply` : "Nothing to reply to yet",
      trend: cur.replyRate != null ? <Trend value={change.replyRate} unit=" pts" suffix={vs} /> : null,
    },
    {
      key: "mediaRate",
      value: cur.mediaRate != null ? `${cur.mediaRate}%` : "–",
      detail: cur.collected ? `${cur.withMedia} of ${cur.collected} reviews` : "No reviews in this period",
      trend: cur.mediaRate != null ? <Trend value={change.mediaRate} unit=" pts" suffix={vs} /> : null,
    },
  ];
  return (
    <div className="tr-metric-tiles">
      <style>{`.tr-metric-tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;align-items:stretch}.tr-metric-tiles>s-clickable{height:100%}@media (max-width:700px){.tr-metric-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}}`}</style>
      {tiles.map((t) => (
        <MetricTile
          key={t.key}
          label={CHART_METRICS[t.key].label}
          value={t.value}
          detail={t.detail}
          trend={t.trend}
          selected={selected === t.key}
          onSelect={() => onSelect(t.key)}
        />
      ))}
    </div>
  );
}

export function chartTitle(metric, bucketDays) {
  const label = CHART_METRICS[metric]?.label || CHART_METRICS.count.label;
  const per = bucketDays === 7 ? "week" : "day";
  return metric === "count" ? `${label} per ${per}` : `${label} by ${per}`;
}

export default function DashboardOverview({ metrics, onRangeChange, onOpenAnalytics, analyticsLocked = false, rangeOptions = [7, 30, 90] }) {
  const [metric, setMetric] = useState("count");
  const [showTable, setShowTable] = useState(false);
  const def = CHART_METRICS[metric] || CHART_METRICS.count;
  const points = metrics.series.map((p) => ({ label: pointLabel(p), value: p[def.key] ?? null, previous: p[def.prevKey] ?? null }));
  const read = (v) => (v == null ? "No data" : def.format(v));
  const rangeText = (RANGE_LABELS[metrics.range] || "").toLowerCase();

  return (
    <s-section>
      <s-stack gap="base">
        <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="base">
          <s-heading>Overview</s-heading>
          <s-stack direction="inline" alignItems="center" gap="small">
            {onOpenAnalytics && (
              <s-stack direction="inline" alignItems="center" gap="small-200">
                <s-button variant="tertiary" onClick={onOpenAnalytics}>View full analytics</s-button>
                {analyticsLocked && <s-badge>Advanced</s-badge>}
              </s-stack>
            )}
            <div style={{ minWidth: 170 }}>
              <PolarisSelect
                label="Date range"
                hideLabel
                value={String(metrics.range)}
                options={rangeOptions.map((value) => ({ value: String(value), label: RANGE_LABELS[value] }))}
                onChange={(v) => onRangeChange(Number(v))}
              />
            </div>
          </s-stack>
        </s-stack>

        <MetricTiles metrics={metrics} selected={metric} onSelect={setMetric} />

        {metrics.current.collected || metrics.previous?.collected ? (
          <s-stack gap="small-200">
            <DailyChart title={chartTitle(metric, metrics.bucketDays)} points={points} format={def.format} {...CHART_SCALE[metric]} />
            <s-stack direction="inline" justifyContent="end">
              <s-button variant="tertiary" onClick={() => setShowTable((v) => !v)}>{showTable ? "Hide table" : "Show as table"}</s-button>
            </s-stack>
            {showTable && (
              <div style={{ maxHeight: 260, overflowY: "auto" }}>
                <s-table>
                  <s-table-header-row>
                    <s-table-header listSlot="primary">Date</s-table-header>
                    <s-table-header>This period</s-table-header>
                    <s-table-header>Previous period</s-table-header>
                  </s-table-header-row>
                  <s-table-body>
                    {[...points].reverse().map((p, i) => (
                      <s-table-row key={`${p.label}-${i}`}>
                        <s-table-cell>{p.label}</s-table-cell>
                        <s-table-cell>{read(p.value)}</s-table-cell>
                        <s-table-cell>{read(p.previous)}</s-table-cell>
                      </s-table-row>
                    ))}
                  </s-table-body>
                </s-table>
              </div>
            )}
          </s-stack>
        ) : (
          <s-stack gap="small-200">
            <s-text type="strong">{chartTitle(metric, metrics.bucketDays)}</s-text>
            <s-text color="subdued">No reviews in {rangeText || "this period"}. New reviews show up here as they arrive.</s-text>
          </s-stack>
        )}
        {metrics.truncated && (
          <s-banner tone="info">This store has a very large number of reviews; the figures use the most recent 50,000.</s-banner>
        )}
      </s-stack>
    </s-section>
  );
}
