// app/components/TrendChart.jsx
// Line graph of one review metric over time, with the previous period as a
// grey comparison line. Plain SVG (Polaris has no chart component).
//   - hover / keyboard (arrow keys) shows a crosshair and a tooltip with both values
//   - "Show as table" lists every point, so nothing depends on hovering
//   - days without data for a rate (no published reviews) leave a gap; no value is made up
import { useEffect, useMemo, useRef, useState } from "react";

const SERIES = "#257de0"; // categorical slot 1 (validated palette)
const PREV = "#a8a8a8"; // comparison line: neutral grey
const GRID = "#e3e3e3";
const TEXT_2 = "#616161";
const SURFACE = "#ffffff";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// Deterministic date label (same on server and browser): "Dec 24"
export function shortDate(key) {
  if (!key) return "";
  const [, m, d] = key.split("-");
  return `${MONTHS[Number(m) - 1]} ${Number(d)}`;
}
export function pointLabel(point) {
  return point.endDate ? `${shortDate(point.date)} – ${shortDate(point.endDate)}` : shortDate(point.date);
}

// Metric definitions shared by the dashboard and the Analytics page.
export const CHART_METRICS = {
  count: {
    label: "Reviews collected",
    key: "count",
    prevKey: "prevCount",
    format: (v) => String(v),
    domain: (max) => [0, 4 * niceStep(max / 4)], // 4 whole-number steps
  },
  avgRating: {
    label: "Average rating",
    key: "avgRating",
    prevKey: "prevAvgRating",
    format: (v) => `${v.toFixed(1)} / 5`,
    domain: () => [0, 5],
  },
  replyRate: {
    label: "Reply rate",
    key: "replyRate",
    prevKey: "prevReplyRate",
    format: (v) => `${v}%`,
    domain: () => [0, 100],
  },
  mediaRate: {
    label: "Photo & video reviews",
    key: "mediaRate",
    prevKey: "prevMediaRate",
    format: (v) => `${v}%`,
    domain: () => [0, 100],
  },
};

// Smallest "round" whole number (1, 2, 5, 10, 20, 50 …) that is >= n.
export function niceStep(n) {
  if (n <= 1) return 1;
  const pow = 10 ** Math.floor(Math.log10(n));
  for (const m of [1, 2, 5, 10]) {
    if (m * pow >= n) return m * pow;
  }
  return 10 * pow;
}

// Split a series into runs of non-null points: a null breaks the line.
function runs(points) {
  const out = [];
  let cur = [];
  for (const p of points) {
    if (p.v == null) {
      if (cur.length) out.push(cur);
      cur = [];
    } else cur.push(p);
  }
  if (cur.length) out.push(cur);
  return out;
}
const pathOf = (run) => run.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join("");

function useWidth(fallback) {
  const ref = useRef(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width);
      if (w > 0) setWidth(w);
    });
    ro.observe(node);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

export default function TrendChart({ series, metric = "count", height = 220, periodLabel = "this period" }) {
  const def = CHART_METRICS[metric] || CHART_METRICS.count;
  const [wrapRef, width] = useWidth(640);
  const [active, setActive] = useState(null);
  const [showTable, setShowTable] = useState(false);

  const pad = { top: 12, right: 12, bottom: 28, left: 44 };
  const plotW = Math.max(10, width - pad.left - pad.right);
  const plotH = height - pad.top - pad.bottom;
  const n = series.length;

  const { cur, prev, ticks, xOf, hasPrev } = useMemo(() => {
    const values = series.flatMap((d) => [d[def.key], d[def.prevKey]]).filter((v) => v != null);
    const [lo, hi] = def.domain(Math.max(0, ...values));
    const step = (hi - lo) / 4;
    const yOf = (v) => pad.top + plotH - ((v - lo) / (hi - lo || 1)) * plotH;
    const x = (i) => pad.left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
    return {
      xOf: x,
      ticks: [0, 1, 2, 3, 4].map((k) => ({ v: lo + k * step, y: yOf(lo + k * step) })),
      cur: series.map((d, i) => ({ x: x(i), y: d[def.key] == null ? 0 : yOf(d[def.key]), v: d[def.key] })),
      prev: series.map((d, i) => ({ x: x(i), y: d[def.prevKey] == null ? 0 : yOf(d[def.prevKey]), v: d[def.prevKey] })),
      hasPrev: series.some((d) => d[def.prevKey] != null && (metric !== "count" || d[def.prevKey] > 0)),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [series, metric, width, height]);

  const curRuns = runs(cur);
  const prevRuns = runs(prev);
  const baseY = pad.top + plotH;
  const tickLabel = (v) => (metric === "avgRating" ? String(v) : metric === "count" ? String(Math.round(v)) : `${Math.round(v)}%`);

  const indexAt = (clientX, rect) => {
    const x = clientX - rect.left - pad.left;
    if (n <= 1) return 0;
    return Math.max(0, Math.min(n - 1, Math.round((x / plotW) * (n - 1))));
  };
  const onMove = (e) => setActive(indexAt(e.clientX, e.currentTarget.getBoundingClientRect()));
  const onKey = (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      setActive((i) => {
        const start = i == null ? n - 1 : i;
        return Math.max(0, Math.min(n - 1, start + (e.key === "ArrowRight" ? 1 : -1)));
      });
    } else if (e.key === "Escape") setActive(null);
  };

  // x-axis labels: first, middle and last point (fewer on narrow screens)
  const xLabels = n <= 1 ? [0] : width < 420 ? [0, n - 1] : [0, Math.floor((n - 1) / 2), n - 1];
  const a = active != null ? series[active] : null;
  const fmt = (v) => (v == null ? "No data" : def.format(v));
  const tipLeft = active != null ? Math.min(Math.max(xOf(active) - 80, 0), width - 170) : 0;

  const summary = (() => {
    const vals = series.map((d) => d[def.key]).filter((v) => v != null);
    if (!vals.length) return `${def.label}: no data for ${periodLabel}.`;
    return `${def.label} from ${pointLabel(series[0])} to ${pointLabel(series[n - 1])}. Highest ${def.format(Math.max(...vals))}, lowest ${def.format(Math.min(...vals))}.`;
  })();

  return (
    <div>
      <div ref={wrapRef} style={{ position: "relative", width: "100%" }}>
        <svg width="100%" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={summary} style={{ display: "block", overflow: "visible" }}>
          {ticks.map((t) => (
            <g key={t.v}>
              <line x1={pad.left} x2={pad.left + plotW} y1={t.y} y2={t.y} stroke={GRID} strokeWidth="1" />
              <text x={pad.left - 8} y={t.y} textAnchor="end" dominantBaseline="middle" fontSize="11" fill={TEXT_2}>{tickLabel(t.v)}</text>
            </g>
          ))}
          {xLabels.map((i, k) => (
            <text
              key={i}
              x={xOf(i)}
              y={height - 8}
              fontSize="11"
              fill={TEXT_2}
              textAnchor={k === 0 && xLabels.length > 1 ? "start" : k === xLabels.length - 1 && xLabels.length > 1 ? "end" : "middle"}
            >
              {shortDate(series[i]?.date)}
            </text>
          ))}

          {hasPrev && prevRuns.map((run, i) => (
            run.length === 1
              ? <circle key={`p${i}`} cx={run[0].x} cy={run[0].y} r="3" fill={PREV} />
              : <path key={`p${i}`} d={pathOf(run)} fill="none" stroke={PREV} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {curRuns.map((run, i) => (
            <g key={`c${i}`}>
              {run.length > 1 && (
                <path d={`${pathOf(run)}L${run[run.length - 1].x.toFixed(1)},${baseY}L${run[0].x.toFixed(1)},${baseY}Z`} fill={SERIES} opacity="0.1" />
              )}
              {run.length === 1
                ? <circle cx={run[0].x} cy={run[0].y} r="4" fill={SERIES} stroke={SURFACE} strokeWidth="2" />
                : <path d={pathOf(run)} fill="none" stroke={SERIES} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
            </g>
          ))}

          {active != null && (
            <g pointerEvents="none">
              <line x1={xOf(active)} x2={xOf(active)} y1={pad.top} y2={baseY} stroke={TEXT_2} strokeWidth="1" />
              {hasPrev && prev[active].v != null && <circle cx={prev[active].x} cy={prev[active].y} r="4" fill={PREV} stroke={SURFACE} strokeWidth="2" />}
              {cur[active].v != null && <circle cx={cur[active].x} cy={cur[active].y} r="5" fill={SERIES} stroke={SURFACE} strokeWidth="2" />}
            </g>
          )}

          {/* hit area: the whole plot, so the pointer only has to be near a date */}
          <rect
            x={pad.left - 8}
            y={pad.top}
            width={plotW + 16}
            height={plotH}
            fill="transparent"
            tabIndex={0}
            role="presentation"
            aria-label="Use the left and right arrow keys to read each point"
            style={{ outline: "none", cursor: "crosshair" }}
            onPointerMove={onMove}
            onPointerLeave={() => setActive(null)}
            onFocus={() => setActive((i) => (i == null ? n - 1 : i))}
            onBlur={() => setActive(null)}
            onKeyDown={onKey}
          />
        </svg>

        {a && (
          <div
            role="status"
            style={{
              position: "absolute", top: 0, left: tipLeft, width: 170, pointerEvents: "none",
              background: SURFACE, border: "1px solid #e3e3e3", borderRadius: 8,
              boxShadow: "0 4px 12px rgba(0,0,0,0.12)", padding: "8px 10px", fontSize: 12, lineHeight: 1.4, color: "#303030",
            }}
          >
            <div style={{ color: TEXT_2, marginBottom: 4 }}>{pointLabel(a)}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 12, height: 2, background: SERIES, borderRadius: 1, flex: "none" }} />
              <strong style={{ fontSize: 13 }}>{fmt(a[def.key])}</strong>
              <span style={{ color: TEXT_2 }}>{periodLabel}</span>
            </div>
            {hasPrev && (
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 12, height: 2, background: PREV, borderRadius: 1, flex: "none" }} />
                <strong style={{ fontSize: 13 }}>{fmt(a[def.prevKey])}</strong>
                <span style={{ color: TEXT_2 }}>previous</span>
              </div>
            )}
          </div>
        )}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
        <div style={{ display: "flex", gap: 16, fontSize: 12, color: TEXT_2 }}>
          {hasPrev && (
            <>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 14, height: 2, background: SERIES, borderRadius: 1 }} /> {cap(periodLabel)}
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 14, height: 2, background: PREV, borderRadius: 1 }} /> Previous period
              </span>
            </>
          )}
        </div>
        <s-button variant="tertiary" onClick={() => setShowTable((v) => !v)}>
          {showTable ? "Hide table" : "Show as table"}
        </s-button>
      </div>

      {showTable && (
        <div style={{ maxHeight: 260, overflowY: "auto", marginTop: 8 }}>
          <s-table>
            <s-table-header-row>
              <s-table-header>Date</s-table-header>
              <s-table-header>{cap(periodLabel)}</s-table-header>
              <s-table-header>Previous period</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {[...series].reverse().map((d) => (
                <s-table-row key={d.date}>
                  <s-table-cell>{pointLabel(d)}</s-table-cell>
                  <s-table-cell>{fmt(d[def.key])}</s-table-cell>
                  <s-table-cell>{fmt(d[def.prevKey])}</s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        </div>
      )}
    </div>
  );
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
