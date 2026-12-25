// Animated area chart for daily numbers. Used by the dashboard and the Analytics page.
// No background of its own, so it sits on the card like everything else. Animations are off for people who ask their device for less motion.
// Days with no data leave a gap; a day standing alone is drawn as a dot with a soft column.
import { useEffect, useId, useState } from "react";

const c = {
  grid: "#f1f1f1", base: "#e3e3e3", text: "#616161", strong: "#303030", previous: "#a0a0a0",
  line: ["#0e9fbf", "#257de0", "#7a5ce0"], glow: "drop-shadow(0 4px 6px rgba(37,125,224,.35))",
  card: "rgba(255,255,255,.96)", edge: "rgba(0,0,0,.10)", spark: "#5fe3ff",
};

const CSS = `
.trc{container-type:inline-size}
@container (max-width:480px){.trc-extra{display:none}}
.trc-reveal{animation:trc-reveal 1.4s cubic-bezier(.6,0,.2,1) both}
.trc-beam{animation:trc-beam 1.4s cubic-bezier(.6,0,.2,1) both}
.trc-grid{transform-origin:left;animation:trc-grid .7s cubic-bezier(.2,.7,.2,1) both}
.trc-rise{transform-origin:bottom;animation:trc-rise .8s .5s cubic-bezier(.2,.9,.2,1) both}
.trc-pop{animation:trc-pop .5s 1.1s cubic-bezier(.2,1.6,.4,1) both}
.trc-ring{animation:trc-ring 2.6s 1.5s ease-out infinite;opacity:0}
.trc-spark{-webkit-mask:linear-gradient(90deg,transparent,#000 70%,transparent) no-repeat;mask:linear-gradient(90deg,transparent,#000 70%,transparent) no-repeat;-webkit-mask-size:16% 200%;mask-size:16% 200%;animation:trc-spark 4.5s 1.6s linear infinite;opacity:0}
.trc-follow{transition:left .16s ease-out,bottom .16s ease-out,transform .16s ease-out}
.trc-plot:hover .trc-spark,.trc-plot:hover .trc-ring{animation-play-state:paused}
@keyframes trc-reveal{from{clip-path:inset(-40px 100% -10px 0)}to{clip-path:inset(-40px -10px -10px 0)}}
@keyframes trc-beam{from{left:0;opacity:1}85%{opacity:1}to{left:100%;opacity:0}}
@keyframes trc-grid{from{transform:scaleX(0);opacity:0}}
@keyframes trc-rise{from{transform:scaleY(0);opacity:0}}
@keyframes trc-pop{from{transform:scale(0);opacity:0}}
@keyframes trc-ring{0%{transform:scale(.5);opacity:.9}70%,100%{transform:scale(3.4);opacity:0}}
@keyframes trc-spark{0%{-webkit-mask-position:-19% 50%;mask-position:-19% 50%;opacity:1}70%{-webkit-mask-position:119% 50%;mask-position:119% 50%;opacity:1}71%,100%{-webkit-mask-position:119% 50%;mask-position:119% 50%;opacity:0}}
@media (prefers-reduced-motion:reduce){.trc *{animation:none!important;transition:none!important}.trc-beam,.trc-spark,.trc-ring{display:none}}
`;

// Counts from 0 to the number while the peak label appears.
function CountUp({ value, format }) {
  const [now, setNow] = useState(value);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setNow(value);
    let frame;
    const start = performance.now() + 1000;
    const tick = (time) => {
      const t = Math.min(1, Math.max(0, (time - start) / 700));
      const eased = value * (1 - (1 - t) ** 3);
      setNow(t === 1 ? value : Number.isInteger(value) ? Math.round(eased) : Math.round(eased * 10) / 10);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return format(now);
}

function scale(max, fixedStep) {
  if (fixedStep) return { top: max, step: fixedStep };
  let step = 1;
  for (let power = 1; Math.ceil(max / step) > 4; power *= 10) step = [2, 5, 10].map((n) => n * power).find((n) => Math.ceil(max / n) <= 4) || 10 * power;
  return { top: Math.max(step, Math.ceil(max / step) * step), step };
}

// Monotone curve: smooth, but never goes above or below the real numbers.
function curve(pts) {
  const n = pts.length;
  const slope = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / (p[0] - pts[i][0]));
  const tangent = pts.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    const [a, b] = [slope[i - 1], slope[i]];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return pts.reduce((d, p, i) => {
    if (i === 0) return `M${p}`;
    const prev = pts[i - 1];
    const h = (p[0] - prev[0]) / 3;
    return `${d} C${prev[0] + h},${prev[1] + tangent[i - 1] * h} ${p[0] - h},${p[1] - tangent[i] * h} ${p}`;
  }, "");
}

const canvas = { viewBox: "0 0 100 100", preserveAspectRatio: "none", "aria-hidden": true, style: { position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" } };

/**
 * points: [{ label, value: number | null, previous: number | null }]
 * max + step: fixed scale, for example 5 and 1 for ratings, 100 and 25 for percentages
 * format: (number) => string; axisFormat: for the numbers on the left axis (defaults to format)
 */
export default function DailyChart({ title, points, max, step, format = String, axisFormat = format }) {
  const dot = { position: "absolute", width: 12, height: 12, borderRadius: "50%", boxSizing: "border-box", background: c.line[1], border: "2.5px solid #fff", boxShadow: `0 0 0 4px ${c.line[1]}33, 0 0 16px ${c.line[1]}` };
  const gradient = `fill-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [active, setActive] = useState(null);
  const count = points.length;
  const axis = scale(max || Math.max(0, ...points.flatMap((p) => [p.value ?? 0, p.previous ?? 0])), step);
  const x = (i) => ((i + 0.5) / count) * 100;
  const y = (v) => (v / axis.top) * 100;
  const read = (v) => (v == null ? "No data" : format(v));
  const hasPrevious = points.some((p) => p.previous != null);
  const ticks = Array.from({ length: Math.round(axis.top / axis.step) + 1 }, (_, i) => i * axis.step);
  const dates = [...new Set([0, 1, 2, 3, 4, 5].map((n) => Math.round((n * (count - 1)) / 5)))];

  const runs = (key) => {
    const out = [];
    points.forEach((p, i) => {
      if (p[key] == null) return;
      if (i > 0 && points[i - 1][key] != null) out[out.length - 1].push(i);
      else out.push([i]);
    });
    return out;
  };
  const line = (run, key) => curve(run.map((i) => [x(i), 100 - y(points[i][key])]));
  const current = runs("value");
  const alone = current.filter((r) => r.length === 1).map((r) => r[0]);
  const joined = current.filter((r) => r.length > 1);
  const days = current.flat();
  const peak = days.length ? days.reduce((best, i) => (points[i].value > points[best].value ? i : best)) : null;
  const hasPeak = peak != null && (points[peak].value > 0 || days.length === 1);
  const point = active == null ? null : points[active];

  const onKeyDown = (e) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!move || !count) return;
    e.preventDefault();
    setActive((i) => Math.min(count - 1, Math.max(0, (i ?? (move > 0 ? -1 : count)) + move)));
  };
  const onPointer = (e) => {
    if (!count) return;
    const box = e.currentTarget.getBoundingClientRect();
    setActive(Math.min(count - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * count))));
  };

  // New data gets a new key, so the drawing animation plays again.
  const drawing = `${title}|${points.map((p) => `${p.label}:${p.value}`).join()}`;

  return (
    <div className="trc" style={{ color: c.strong }}>
      <style>{CSS}</style>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12, fontSize: 13, lineHeight: "20px" }}>
        <b style={{ fontWeight: 600 }}>{title}</b>
        {hasPrevious && (
          <span style={{ display: "flex", alignItems: "center", gap: 8, color: c.text, fontSize: 12 }}>
            <i style={{ width: 14, height: 3, borderRadius: 2, background: c.line[1] }} />This period
            <i style={{ width: 14, height: 3, borderRadius: 2, background: c.previous, marginLeft: 8 }} />Previous period
          </span>
        )}
      </div>

      <div
        className="trc-plot" role="img" tabIndex={0} aria-label={`${title}. ${peak == null ? "No data." : `Highest: ${read(points[peak].value)} on ${points[peak].label}.`} Use the arrow keys to read each day.`}
        onPointerMove={onPointer} onPointerDown={onPointer} onPointerLeave={() => setActive(null)} onBlur={() => setActive(null)} onKeyDown={onKeyDown}
        style={{ position: "relative", height: 230, margin: "36px 0 8px 40px", touchAction: "pan-y" }}
      >
        {ticks.map((t, n) => (
          <div key={t} style={{ position: "absolute", left: 0, right: 0, bottom: `${y(t)}%`, height: 1 }}>
            <div className="trc-grid" style={{ height: 1, background: t ? c.grid : c.base, animationDelay: `${n * 70}ms` }} />
            <span style={{ position: "absolute", right: "100%", marginRight: 12, top: -8, fontSize: 12, lineHeight: "16px", color: c.text, whiteSpace: "nowrap" }}>{axisFormat(t)}</span>
          </div>
        ))}

        <div key={drawing}>
          {alone.map((i) => (
            <i key={i} className="trc-rise" style={{ position: "absolute", left: `calc(${x(i)}% - 14px)`, width: 28, bottom: 0, height: `${y(points[i].value)}%`, background: `linear-gradient(${c.line[1]}88, ${c.line[1]}05)`, borderRadius: "14px 14px 0 0" }} />
          ))}

          <svg className="trc-reveal" {...canvas}>
            <defs>
              <linearGradient id={`${gradient}a`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={c.line[1]} stopOpacity=".55" /><stop offset="1" stopColor={c.line[1]} stopOpacity=".02" /></linearGradient>
              <linearGradient id={`${gradient}b`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="0">{c.line.map((color, n) => <stop key={color} offset={n / 2} stopColor={color} />)}</linearGradient>
            </defs>
            {runs("previous").filter((r) => r.length > 1).map((r) => <path key={`p${r[0]}`} d={line(r, "previous")} fill="none" stroke={c.previous} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />)}
            {joined.map((r) => (
              <g key={r[0]}>
                <path d={`${line(r, "value")} L${x(r[r.length - 1])},100 L${x(r[0])},100 Z`} fill={`url(#${gradient}a)`} />
                <path d={line(r, "value")} fill="none" stroke={`url(#${gradient}b)`} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" style={{ filter: c.glow }} />
              </g>
            ))}
          </svg>

          {joined.length > 0 && (
            <>
              <svg className="trc-spark" {...canvas}>
                {joined.map((r) => <path key={r[0]} d={line(r, "value")} fill="none" stroke={c.spark} strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" />)}
              </svg>
              <i className="trc-beam" style={{ position: "absolute", top: -10, bottom: 0, width: 2, marginLeft: -1, background: `linear-gradient(transparent, ${c.line[0]}, transparent)`, boxShadow: `0 0 18px 3px ${c.line[0]}88`, pointerEvents: "none" }} />
            </>
          )}

          {alone.map((i) => <i key={i} className="trc-pop" style={{ ...dot, left: `calc(${x(i)}% - 6px)`, bottom: `calc(${y(points[i].value)}% - 6px)` }} />)}

          {hasPeak && (
            <div style={{ opacity: active == null ? 1 : 0, transition: "opacity .15s" }}>
              <i className="trc-ring" style={{ position: "absolute", left: `calc(${x(peak)}% - 8px)`, bottom: `calc(${y(points[peak].value)}% - 8px)`, width: 16, height: 16, borderRadius: "50%", boxSizing: "border-box", border: `1.5px solid ${c.line[0]}` }} />
              <i className="trc-pop" style={{ ...dot, left: `calc(${x(peak)}% - 6px)`, bottom: `calc(${y(points[peak].value)}% - 6px)` }} />
              <div style={{ position: "absolute", left: `${x(peak)}%`, bottom: `calc(${y(points[peak].value)}% + 16px)`, transform: `translateX(-${Math.min(85, Math.max(15, x(peak)))}%)` }}>
                <div className="trc-pop" style={{ background: c.card, border: `1px solid ${c.edge}`, boxShadow: `0 0 18px ${c.line[1]}55`, color: c.strong, fontSize: 12, fontWeight: 650, lineHeight: "16px", padding: "3px 10px", borderRadius: 10, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                  <CountUp value={points[peak].value} format={format} /> · {points[peak].label}
                </div>
              </div>
            </div>
          )}
        </div>

        {point && (
          <div aria-live="polite" style={{ pointerEvents: "none" }}>
            <i className="trc-follow" style={{ position: "absolute", left: `${x(active)}%`, top: -10, bottom: 0, width: 1, background: `linear-gradient(transparent, ${c.line[0]})` }} />
            {point.value != null && <i className="trc-follow" style={{ ...dot, left: `calc(${x(active)}% - 6px)`, bottom: `calc(${y(point.value)}% - 6px)` }} />}
            <div className="trc-follow" style={{ position: "absolute", top: -30, left: `${x(active)}%`, transform: x(active) > 60 ? "translateX(calc(-100% - 16px))" : "translateX(16px)", background: c.card, border: `1px solid ${c.edge}`, borderRadius: 12, padding: "8px 12px", fontSize: 12, lineHeight: "18px", whiteSpace: "nowrap", boxShadow: "0 4px 16px rgba(0,0,0,.14)", zIndex: 1 }}>
              <span style={{ color: c.text }}>{point.label}</span><br />
              <b style={{ fontSize: 15 }}>{read(point.value)}</b><br />
              <span style={{ color: c.text }}>Previous period: {read(point.previous)}</span>
            </div>
          </div>
        )}
      </div>

      {count > 0 && (
        <div aria-hidden="true" style={{ position: "relative", height: 16, marginLeft: 40, fontSize: 12, lineHeight: "16px", color: c.text }}>
          {dates.map((i, n) => <span key={i} className={[1, 3, 4].includes(n) && n < dates.length - 1 ? "trc-extra" : undefined} style={{ position: "absolute", left: `${x(i)}%`, transform: `translateX(${count === 1 ? "-50%" : i === 0 ? "-20%" : i === count - 1 ? "-80%" : "-50%"})`, whiteSpace: "nowrap" }}>{points[i].label}</span>)}
        </div>
      )}
    </div>
  );
}
