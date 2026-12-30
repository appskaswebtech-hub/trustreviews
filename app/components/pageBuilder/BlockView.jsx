// Real-size view of one Page Builder block, used by the builder canvas and
// its Preview. It follows the storefront renderer
// (extensions/product-review/assets/custom-template.js) so the merchant sees
// what shoppers will see. Filters, sorting, search, the slider, the
// accordion and popups all work here too.
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { BLOCK_DEFS, WIDGET_BLOCKS } from "../../utils/builderBlocks";
import ReviewWidgetPreview from "../ReviewWidgetPreview";
import { TrCards } from "./trCards";

// Reviews and rating numbers shown in the blocks.
export const BuilderDataContext = createContext({ reviews: [], avg: 0, total: 0, breakdown: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } });
// Screen size being designed for: "desktop" | "tablet" | "mobile".
export const DeviceContext = createContext("desktop");
// Saved design of each app widget: { [widgetKey]: { style, settings, heading } }.
export const WidgetsContext = createContext({});
// Filter, sort and search chosen by the shopper; shared by the list blocks.
export const ListStateContext = createContext(null);

const SHADOWS = { none: "none", soft: "0 2px 8px rgba(0,0,0,.08)", medium: "0 4px 16px rgba(0,0,0,.12)", strong: "0 8px 32px rgba(0,0,0,.18)", glow: "0 0 20px rgba(42,116,201,.27)" };
const justify = (a) => (a === "center" ? "center" : a === "right" ? "flex-end" : "flex-start");
const initials = (name) => String(name || "A").trim().split(/\s+/).map((w) => w[0] || "").join("").toUpperCase().slice(0, 1) || "A";
const fmtDate = (d) => { try { return new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }); } catch { return ""; } };

export function ListStateProvider({ children }) {
  const [star, setStar] = useState(0);
  const [sort, setSort] = useState("newest");
  const [query, setQuery] = useState("");
  const value = useMemo(() => ({ star, setStar, sort, setSort, query, setQuery }), [star, sort, query]);
  return <ListStateContext.Provider value={value}>{children}</ListStateContext.Provider>;
}

function useList() {
  return useContext(ListStateContext) || { star: 0, setStar() {}, sort: "newest", setSort() {}, query: "", setQuery() {} };
}

export function Stars({ rating = 5, color = "#F59E0B", size = 14 }) {
  return (
    <span style={{ display: "inline-flex", gap: 1, fontSize: size, lineHeight: 1 }} aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => <span key={i} style={{ color: i <= Math.round(rating) ? color : "#d9d9d9" }}>★</span>)}
    </span>
  );
}

// The block's own box: padding, background, border, radius, shadow, width.
export function boxStyle(st = {}) {
  const width = Number(st.widthVal) > 0 && Number(st.widthVal) < 100 || st.widthUnit === "px" ? `${st.widthVal}${st.widthUnit || "%"}` : undefined;
  return {
    padding: `${st.paddingT || 0}px ${st.paddingR || 0}px ${st.paddingB || 0}px ${st.paddingL || 0}px`,
    background: st.bgColor || undefined,
    borderRadius: st.radius && (st.bgColor || st.borderW) ? st.radius : undefined,
    border: st.borderW ? `${st.borderW}px ${st.borderStyle || "solid"} ${st.borderColor || "#e4e4e4"}` : undefined,
    boxShadow: SHADOWS[st.shadow] && st.shadow !== "none" ? SHADOWS[st.shadow] : undefined,
    minHeight: st.minH || undefined,
    width,
    maxWidth: "100%",
    marginLeft: width && (st.alignSelf === "center" || st.alignSelf === "flex-end") ? "auto" : undefined,
    marginRight: width && st.alignSelf === "center" ? "auto" : undefined,
    boxSizing: "border-box",
  };
}

export function typoStyle(st = {}, fallback = {}) {
  return {
    fontFamily: st.fontFamily && st.fontFamily !== "inherit" ? st.fontFamily : undefined,
    fontSize: st.fontSize || fallback.fontSize,
    fontWeight: st.fontWeight || fallback.fontWeight,
    lineHeight: st.lineHeight || fallback.lineHeight,
    textAlign: st.textAlign || "left",
    color: st.color || fallback.color,
    letterSpacing: st.letterSpacing ? `${st.letterSpacing}px` : undefined,
    textTransform: st.textTransform && st.textTransform !== "none" ? st.textTransform : undefined,
    margin: 0,
  };
}

function ReviewCard({ r, st, radius, bg, border, shadow, padding }) {
  if (st.cardStyle) {
    const html = TrCards.card(r, {
      style: st.cardStyle, star: st.starColor || "#E0A100", accent: st.accentColor || "#1a1a1a",
      bg, border, radius, pad: padding, avatar: st.showAvatar !== false, date: st.showDate !== false,
      verified: st.showVerified !== false, media: st.showMedia !== false, helpful: !!st.showHelpful,
    });
    return <div style={{ height: "100%" }} dangerouslySetInnerHTML={{ __html: html }} />;
  }
  const accent = st.accentColor || "#F59E0B";
  return (
    <div className="tr-card" style={{ background: bg || "#fff", border: `1px solid ${border || "#e4e4e4"}`, borderRadius: radius ?? 12, padding: padding ?? 16, boxShadow: shadow, boxSizing: "border-box", minWidth: 0, height: "100%" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        {st.showAvatar !== false && (
          <span className="tr-avatar" style={{ width: 30, height: 30, borderRadius: "50%", background: "#1f1f1f", color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, flexShrink: 0 }}>{initials(r.customer)}</span>
        )}
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#1a1a1a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.customer || "Customer"}</div>
          {st.showVerified !== false && r.isVerified && <div style={{ fontSize: 11, color: "#107837" }}>✓ Verified</div>}
        </div>
      </div>
      <div className="tr-stars" style={{ marginBottom: 8 }}><Stars rating={r.rating || 5} color={accent} size={14} /></div>
      {r.title && <div style={{ fontSize: 13.5, fontWeight: 700, color: "#1a1a1a", marginBottom: 4 }}>{r.title}</div>}
      <p className="tr-text" style={{ fontSize: 13.5, color: "#333", lineHeight: 1.55, margin: 0, overflowWrap: "anywhere" }}>{r.comment || ""}</p>
      {st.showMedia !== false && r.mediaUrl && !/\.(mp4|webm|mov)(\?|$)/i.test(r.mediaUrl) && (
        <img src={r.mediaUrl} alt="" style={{ width: "100%", maxHeight: 160, objectFit: "cover", borderRadius: 8, marginTop: 10, display: "block" }} />
      )}
      {st.showDate !== false && r.createdAt && <div style={{ fontSize: 11, color: "#6b7280", marginTop: 10 }}>{fmtDate(r.createdAt)}</div>}
      {st.showHelpful && <div style={{ fontSize: 11.5, color: "#6b7280", marginTop: 8 }}>Helpful? 👍 0 · 👎 0</div>}
    </div>
  );
}

function useFilteredReviews() {
  const { reviews } = useContext(BuilderDataContext);
  const { star, sort, query } = useList();
  return useMemo(() => {
    const q = query.trim().toLowerCase();
    const arr = reviews.filter((r) => (!star || r.rating === star) && (!q || [r.customer, r.comment, r.title].some((x) => String(x || "").toLowerCase().includes(q))));
    if (sort === "highest") arr.sort((a, b) => b.rating - a.rating);
    else if (sort === "lowest") arr.sort((a, b) => a.rating - b.rating);
    else arr.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return arr;
  }, [reviews, star, sort, query]);
}

function ReviewList({ st }) {
  const device = useContext(DeviceContext);
  const list = useFilteredReviews();
  const perPage = st.perPage || 9;
  const [pages, setPages] = useState(1);
  const shown = list.slice(0, pages * perPage);
  let cols = st.columns || 3;
  if (device === "tablet") cols = Math.min(cols, 2);
  if (device === "mobile") cols = 1;
  const gap = st.gap ?? 16;
  const layout = st.layout || "grid";
  const card = (r, i) => <ReviewCard key={r.id || i} r={r} st={st} radius={st.cardRadius} bg={st.cardBg} border={st.cardBorder} padding={st.cardPadding} shadow={st.cardShadow && st.cardShadow !== "none" ? SHADOWS[st.cardShadow] : undefined} />;
  if (!list.length) return <p style={{ color: "#6b7280", textAlign: "center", padding: "28px 0", margin: 0, fontSize: 14 }}>No reviews match.</p>;
  let body;
  if (layout === "compact") {
    body = (
      <div style={{ display: "flex", flexDirection: "column" }}>
        {shown.map((r, i) => (
          <div key={r.id || i} style={{ display: "flex", gap: 10, alignItems: "center", padding: "10px 0", borderBottom: `1px solid ${st.cardBorder || "#e4e4e4"}`, fontSize: 13.5 }}>
            <Stars rating={r.rating} color={st.accentColor || "#F59E0B"} size={13} />
            <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "#333" }}>{r.comment}</span>
            <strong style={{ fontSize: 12.5 }}>{r.customer}</strong>
          </div>
        ))}
      </div>
    );
  } else if (layout === "featured") {
    body = (
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap }}>
        {shown.map((r, i) => (
          <div key={r.id || i} className={i === 0 ? "tr-featured" : undefined} style={i === 0 && cols > 1 ? { gridColumn: `span ${Math.min(2, cols)}`, gridRow: cols > 2 ? "span 2" : undefined, fontSize: 16 } : undefined}>{card(r, i)}</div>
        ))}
      </div>
    );
  } else if (layout === "list") {
    body = <div style={{ display: "flex", flexDirection: "column", gap }}>{shown.map(card)}</div>;
  } else if (layout === "masonry") {
    body = <div style={{ columnCount: cols, columnGap: gap }}>{shown.map((r, i) => <div key={r.id || i} style={{ breakInside: "avoid", marginBottom: gap }}>{card(r, i)}</div>)}</div>;
  } else {
    body = <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap }}>{shown.map(card)}</div>;
  }
  return (
    <div>
      {body}
      {shown.length < list.length && (
        <div style={{ textAlign: "center", marginTop: gap }}>
          <button type="button" className="tr-btn" onClick={() => setPages((p) => p + 1)} style={{ padding: "8px 20px", borderRadius: 8, border: "1px solid #c9c9c9", background: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Load more</button>
        </div>
      )}
    </div>
  );
}

// Moves only with the arrow buttons, the dots, a swipe or autoplay. There is
// no scrollbar. perView cards show at once; the count follows the screen size.
export function slidesPerView(st, device) {
  const pick = device === "mobile" ? st.perViewMobile ?? 1 : device === "tablet" ? st.perViewTablet ?? 2 : st.perView ?? 3;
  return Math.max(1, Math.min(6, Number(pick) || 1));
}

function Slider({ st }) {
  const { reviews } = useContext(BuilderDataContext);
  const device = useContext(DeviceContext);
  const items = reviews.slice(0, Math.max(1, st.maxReviews || 12));
  const per = Math.min(slidesPerView(st, device), Math.max(1, items.length));
  const maxStart = Math.max(0, items.length - per);
  const [start, setStart] = useState(0);
  const [hover, setHover] = useState(false);
  const touchX = useRef(null);
  const gap = st.gap ?? 20;
  const accent = st.accentColor || "#1a1a1a";
  const loop = st.loop !== false;
  const at = Math.min(start, maxStart);

  const go = (to) => {
    if (to > maxStart) to = loop ? 0 : maxStart;
    if (to < 0) to = loop ? maxStart : 0;
    setStart(to);
  };
  useEffect(() => {
    if (!st.autoplay || hover || maxStart === 0) return undefined;
    const id = setInterval(() => setStart((s) => (s >= maxStart ? 0 : s + 1)), Math.max(2, st.autoplayDelay || 4) * 1000);
    return () => clearInterval(id);
  }, [st.autoplay, st.autoplayDelay, hover, maxStart]);

  if (!items.length) return <p style={{ color: "#6b7280", fontSize: 14, margin: 0 }}>No reviews yet.</p>;
  const cardW = `calc((100% - ${gap * (per - 1)}px) / ${per})`;
  const shift = `calc(${at} * ((100% - ${gap * (per - 1)}px) / ${per} + ${gap}px))`;
  const arrow = (dir) => {
    const disabled = !loop && (dir < 0 ? at === 0 : at === maxStart);
    return (
      <button type="button" aria-label={dir < 0 ? "Previous reviews" : "Next reviews"} disabled={disabled} onClick={() => go(at + dir)}
        style={{ width: 36, height: 36, borderRadius: "50%", border: "1px solid #e4e4e4", background: "#fff", boxShadow: "0 2px 8px rgba(0,0,0,.12)", color: accent, fontSize: 20, lineHeight: 1, cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.35 : 1, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", padding: 0 }}>
        {dir < 0 ? "‹" : "›"}
      </button>
    );
  };
  const showArrows = st.showArrows !== false && maxStart > 0;
  return (
    <div onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {showArrows && arrow(-1)}
        <div style={{ overflow: "hidden", flex: 1, minWidth: 0 }}
          onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => {
            if (touchX.current == null) return;
            const dx = e.changedTouches[0].clientX - touchX.current;
            touchX.current = null;
            if (Math.abs(dx) > 40) go(at + (dx < 0 ? 1 : -1));
          }}>
          <div style={{ display: "flex", gap, transform: `translateX(calc(-1 * ${shift}))`, transition: "transform .4s ease" }}>
            {items.map((r, i) => (
              <div key={r.id || i} style={{ flex: `0 0 ${cardW}`, minWidth: 0 }}>
                <ReviewCard r={r} st={st} radius={st.cardRadius ?? 14} bg={st.cardBg} border="#e4e4e4" />
              </div>
            ))}
          </div>
        </div>
        {showArrows && arrow(1)}
      </div>
      {st.showDots !== false && maxStart > 0 && (
        <div style={{ display: "flex", justifyContent: "center", gap: 6, marginTop: 14 }}>
          {Array.from({ length: maxStart + 1 }, (_, i) => (
            <button key={i} type="button" aria-label={`Go to review ${i + 1}`} onClick={() => go(i)}
              style={{ width: i === at ? 20 : 8, height: 8, borderRadius: 4, border: "none", padding: 0, background: i === at ? accent : "#d9d9d9", cursor: "pointer", transition: "width .2s" }} />
          ))}
        </div>
      )}
    </div>
  );
}

function Accordion({ st }) {
  const items = String(st.items || "").split("\n").map((l) => l.split("|")).filter((p) => p[0] && p[0].trim());
  const [open, setOpen] = useState(st.firstOpen !== false ? 0 : -1);
  const line = st.lineColor || "#e4e4e4";
  return (
    <div style={{ borderTop: `1px solid ${line}` }}>
      {items.map(([q, ...a], i) => (
        <div key={i} style={{ borderBottom: `1px solid ${line}` }}>
          <button type="button" onClick={() => setOpen(open === i ? -1 : i)} aria-expanded={open === i}
            style={{ width: "100%", display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", padding: "14px 2px", background: "none", border: "none", cursor: "pointer", fontSize: 15, fontWeight: 600, color: st.accentColor || "#1a1a1a", textAlign: "left" }}>
            <span>{q.trim()}</span><span aria-hidden="true">{open === i ? "−" : "+"}</span>
          </button>
          {open === i && <div style={{ padding: "0 2px 14px", fontSize: 14, color: "#444", lineHeight: 1.6 }}>{a.join("|").trim()}</div>}
        </div>
      ))}
    </div>
  );
}

function BtnLike({ text, bg, color, radius, size, outline, fullWidth, onClick }) {
  const pad = { small: "6px 14px", medium: "10px 22px", large: "14px 30px" }[size] || "10px 22px";
  const fs = { small: 12.5, medium: 14, large: 16 }[size] || 14;
  return (
    <button type="button" className="tr-btn" onClick={onClick}
      style={{ display: "inline-flex", justifyContent: "center", padding: pad, borderRadius: radius ?? 8, background: outline ? "transparent" : bg, color: outline ? bg : color, border: `2px solid ${bg}`, fontSize: fs, fontWeight: 600, cursor: "pointer", width: fullWidth ? "100%" : undefined }}>
      {text}
    </button>
  );
}

function PopupBlock({ block, renderColumn }) {
  const st = block.settings || {};
  const [open, setOpen] = useState(false);
  const pad = { small: "6px 14px", medium: "10px 22px", large: "14px 30px" }[st.triggerSize] || "10px 22px";
  return (
    <div>
      <button type="button" className="tr-btn" onClick={() => setOpen(true)} style={{ padding: pad, borderRadius: st.triggerRadius ?? 8, background: st.triggerBg || "#1a1a1a", color: st.triggerColor || "#fff", border: "none", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>{st.triggerText || "View details"}</button>
      {renderColumn && <div style={{ marginTop: 10 }}>{renderColumn(0)}</div>}
      {open && (
        <div role="dialog" aria-modal="true" onClick={() => st.closeOnOutsideClick !== false && setOpen(false)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 12, padding: 24, width: "100%", maxWidth: st.overlayWidth || 560, maxHeight: "85vh", overflowY: "auto", position: "relative" }}>
            {st.showCloseButton !== false && <button type="button" aria-label="Close" onClick={() => setOpen(false)} style={{ position: "absolute", top: 10, right: 12, border: "none", background: "none", fontSize: 22, cursor: "pointer" }}>×</button>}
            {st.popupTitle && <h3 style={{ margin: "0 0 14px", fontSize: 18 }}>{st.popupTitle}</h3>}
            {(block.columns?.[0] || []).map((child) => <BlockView key={child.id} block={child} />)}
          </div>
        </div>
      )}
    </div>
  );
}

// One of the shop's app widgets, drawn with its saved design (sample reviews).
// heading / subheading: text typed on the block (empty = the widget's saved heading).
function WidgetPreview({ widgetKey, heading, subheading }) {
  const saved = useContext(WidgetsContext)[widgetKey];
  const meta = WIDGET_BLOCKS.find((w) => w.key === widgetKey);
  if (!saved) return <div style={{ padding: 24, border: "1px dashed #c9c9c9", borderRadius: 10, color: "#616161", fontSize: 13 }}>Choose a widget in the settings.</div>;
  return (
    <div style={{ position: "relative" }}>
      <div style={{ position: "absolute", top: 6, right: 6, zIndex: 2, fontSize: 11, background: "rgba(48,48,48,.85)", color: "#fff", borderRadius: 6, padding: "2px 7px", pointerEvents: "none" }}>{meta?.label || "Widget"} · sample reviews</div>
      {subheading && saved.style !== "trl_quote_cards" && (
        <p style={{ margin: "0 0 -8px", padding: "12px 16px 0", fontSize: 12, fontWeight: 700, letterSpacing: ".28em", textTransform: "uppercase", background: saved.settings?.backgroundColor || "transparent" }}>{subheading}</p>
      )}
      <ReviewWidgetPreview style={saved.style} settings={saved.settings} heading={heading || saved.heading || "What our customers say"} subheading={subheading} />
    </div>
  );
}

// renderColumn(colIdx): lets the builder canvas put editable children inside a
// container. Without it the children are drawn read-only.
export default function BlockView({ block, renderColumn }) {
  const data = useContext(BuilderDataContext);
  const device = useContext(DeviceContext);
  const list = useList();
  const st = block.settings || {};
  const def = BLOCK_DEFS[block.type];
  const { reviews, avg, total, breakdown } = data;
  const pct = (n) => (total ? Math.round(((breakdown[n] || 0) / total) * 100) : 0);
  const accent = st.accentColor || "#F59E0B";

  const columnsOf = () => block.columns || Array.from({ length: def?.colCount || 1 }, () => []);
  const drawColumn = (ci) => (renderColumn ? renderColumn(ci) : columnsOf()[ci].map((child) => <BlockView key={child.id} block={child} />));

  let inner = null;
  switch (block.type) {
    case "heading": {
      const Tag = ["h1", "h2", "h3", "h4", "p"].includes(st.level) ? st.level : "h2";
      inner = <Tag className="tr-heading" style={typoStyle(st, { fontSize: 28, fontWeight: 800, lineHeight: 1.2, color: "#1a1a1a" })}>{st.text || "Customer reviews"}</Tag>;
      break;
    }
    case "paragraph":
      inner = <p className="tr-text" style={{ ...typoStyle(st, { fontSize: 16, lineHeight: 1.6, color: "#333" }), whiteSpace: "pre-line" }}>{st.text || ""}</p>;
      break;
    case "divider":
      inner = st.type === "space" ? <div style={{ height: st.height || 24 }} /> : <hr style={{ border: "none", borderTop: `${st.height || 1}px solid ${st.lineColor || "#e4e4e4"}`, margin: "8px 0" }} />;
      break;
    case "spacer":
      inner = <div style={{ height: st.size || 32 }} />;
      break;
    case "section":
      inner = <div style={{ display: "flex", flexDirection: "column", gap: st.gap ?? 12 }}>{drawColumn(0)}</div>;
      break;
    case "two_col":
    case "three_col": {
      const n = def.colCount;
      const stack = device === "mobile";
      inner = (
        <div style={{ display: "grid", gridTemplateColumns: stack ? "1fr" : st.colTemplate || `repeat(${n}, minmax(0, 1fr))`, gap: st.gap ?? 24, alignItems: st.alignItems || "start" }}>
          {Array.from({ length: n }, (_, ci) => <div key={ci} style={{ minWidth: 0 }}>{drawColumn(ci)}</div>)}
        </div>
      );
      break;
    }
    case "popup":
      inner = <PopupBlock block={block} renderColumn={renderColumn} />;
      break;
    case "summary": {
      const score = avg.toFixed(1);
      const count = st.showTotal !== false ? <div style={{ fontSize: 12.5, color: "#6b7280", marginTop: 3 }}>Based on {total} reviews</div> : null;
      if (st.style === "badge") {
        inner = (
          <div style={{ display: "flex", justifyContent: justify(st.align) }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 10, padding: "8px 16px", borderRadius: 999, background: "#fff", boxShadow: "0 4px 14px rgba(0,0,0,.08)", border: "1px solid #ececec", fontSize: 14 }}>
              <Stars rating={avg} color={accent} size={15} /><strong>{score}</strong>{st.showTotal !== false && <span style={{ color: "#6b7280" }}>· {total} reviews</span>}
            </span>
          </div>
        );
      } else if (st.style === "hero") {
        inner = (
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 72, fontWeight: 800, lineHeight: 1, letterSpacing: "-.03em" }}>{score}</div>
            <div style={{ margin: "8px 0 4px" }}><Stars rating={avg} color={accent} size={24} /></div>
            {count}
          </div>
        );
      } else if (st.style === "card") {
        inner = (
          <div style={{ display: "flex", gap: 24, alignItems: "center", flexWrap: "wrap", padding: 22, borderRadius: 16, background: "#fff", border: "1px solid #ececec", boxShadow: "0 8px 26px rgba(0,0,0,.06)" }}>
            <div style={{ textAlign: "center", minWidth: 110 }}>
              <div style={{ fontSize: 48, fontWeight: 800, lineHeight: 1 }}>{score}</div>
              <div style={{ margin: "6px 0 2px" }}><Stars rating={avg} color={accent} size={16} /></div>
              {count}
            </div>
            <div style={{ flex: 1, minWidth: 180, display: "flex", flexDirection: "column", gap: 6 }}>
              {[5, 4, 3, 2, 1].map((n) => (
                <div key={n} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5 }}>
                  <span style={{ width: 26 }}>{n} ★</span>
                  <div style={{ flex: 1, height: 8, borderRadius: 4, background: "#eee", overflow: "hidden" }}><div style={{ width: `${pct(n)}%`, height: "100%", background: accent, borderRadius: 4 }} /></div>
                  <span style={{ width: 24, textAlign: "right", color: "#6b7280" }}>{breakdown[n] || 0}</span>
                </div>
              ))}
            </div>
          </div>
        );
      } else {
        inner = (
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", justifyContent: justify(st.align) }}>
            <div className="tr-summary" style={{ fontSize: st.style === "large" ? 56 : 40, fontWeight: 800, color: st.scoreColor || st.accentColor || "#1a1a1a", lineHeight: 1 }}>{score}</div>
            <div><Stars rating={avg} color={accent} size={st.style === "large" ? 22 : 16} />{count}</div>
          </div>
        );
      }
      break;
    }
    case "progress_bars": {
      const ps = st.style || "classic";
      const h = ps === "thin" ? 4 : ps === "bold" ? 14 : st.barHeight || 8;
      const rad = ps === "bold" ? 7 : ps === "thin" ? 2 : st.barRadius ?? 4;
      inner = (
        <div style={{ display: "flex", flexDirection: "column", gap: ps === "bold" ? 10 : 7, ...(ps === "boxed" ? { padding: 18, borderRadius: 14, border: "1px solid #ececec", background: "#fff", boxShadow: "0 6px 20px rgba(0,0,0,.05)" } : {}) }}>
          {[5, 4, 3, 2, 1].map((n) => (
            <div key={n} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <span style={{ width: 28, color: "#374151", whiteSpace: "nowrap" }}>{n} <span style={{ color: accent }}>★</span></span>
              <div className="tr-bar" style={{ flex: 1, height: h, background: st.trackColor || "#e4e4e4", borderRadius: rad, overflow: "hidden" }}>
                <div style={{ width: `${pct(n)}%`, height: "100%", background: st.accentColor || "#E0A100", borderRadius: rad }} />
              </div>
              {st.showCount !== false && <span style={{ width: 26, color: "#6b7280", textAlign: "right" }}>{breakdown[n] || 0}</span>}
              {st.showPercent && <span style={{ width: 34, color: "#6b7280", textAlign: "right" }}>{pct(n)}%</span>}
            </div>
          ))}
        </div>
      );
      break;
    }
    case "stats_row": {
      const items = [st.showAvg !== false && [avg.toFixed(1), "Average rating"], st.showTotal !== false && [String(total), "Reviews"], st.showFiveStar !== false && [String(breakdown[5] || 0), "5 star reviews"]].filter(Boolean);
      inner = (
        <div style={{ display: st.layout === "grid" ? "grid" : "flex", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: st.style === "plain" ? 0 : 12, flexWrap: "wrap" }}>
          {items.map(([v, l], i) => (
            <div key={l} style={{ flex: 1, minWidth: 90, textAlign: "center", padding: st.style === "plain" ? "6px 14px" : "16px 14px", borderRadius: st.statRadius ?? 12,
              ...(st.style === "outline" ? { border: `1.5px solid ${st.accentColor || "#1a1a1a"}` } : st.style === "dark" ? { background: "#141414" } : st.style === "plain" ? { borderLeft: i ? "1px solid #e4e4e4" : "none", borderRadius: 0 } : { background: st.statBg || "#f9fafb" }) }}>
              <div style={{ fontSize: 28, fontWeight: 800, color: st.style === "dark" ? "#fff" : st.accentColor || "#1a1a1a" }}>{v}</div>
              <div style={{ fontSize: 12, color: st.style === "dark" ? "#bdbdbd" : "#6b7280", marginTop: 2 }}>{l}</div>
            </div>
          ))}
        </div>
      );
      break;
    }
    case "review_list":
      inner = <ReviewList st={st} />;
      break;
    case "slider":
      inner = <Slider st={st} />;
      break;
    case "testimonial": {
      const r = reviews.find((x) => x.rating === 5) || reviews[0];
      if (!r) break;
      const ts = st.style || "card";
      const dark = ts === "dark";
      const bgs = { card: st.cardBg || "#f6f3ef", quote: "transparent", minimal: "transparent", dark: "#141414", gradient: `linear-gradient(135deg, ${st.accentColor || "#1a1a1a"}, #3b3b6d)`, split: st.cardBg || "#f6f3ef" };
      const light = dark || ts === "gradient";
      const quote = (
        <div style={{ flex: 1, minWidth: 0 }}>
          {st.showQuote && <div style={{ fontSize: st.quoteSize || 48, color: light ? "#fff" : st.accentColor || "#1a1a1a", opacity: light ? 0.5 : 0.25, lineHeight: 0.8, fontFamily: "Georgia, serif" }}>&ldquo;</div>}
          <div style={{ marginBottom: 10 }}><Stars rating={r.rating} color={light ? "#FFD36E" : "#E0A100"} size={16} /></div>
          <p style={{ fontSize: 19, color: light ? "#fff" : st.textColor || "#1a1a1a", lineHeight: 1.6, margin: "0 0 14px" }}>{r.comment}</p>
          <div style={{ fontSize: 13, fontWeight: 700, color: light ? "#fff" : "#1a1a1a" }}>{r.customer}</div>
        </div>
      );
      const photo = ts === "split" ? (reviews.find((x) => x.mediaUrl && !/\.(mp4|webm|mov)(\?|$)/i.test(x.mediaUrl)) || {}).mediaUrl : null;
      inner = (
        <div style={{ background: bgs[ts], borderRadius: 16, padding: ts === "minimal" ? 0 : "30px 34px", textAlign: ts === "split" ? "left" : st.align || "center", borderLeft: ts === "quote" ? `4px solid ${st.accentColor || "#1a1a1a"}` : undefined, display: ts === "split" ? "flex" : "block", gap: 28, alignItems: "center", flexWrap: "wrap" }}>
          {ts === "split" && (photo
            ? <img src={photo} alt="" style={{ width: 220, maxWidth: "100%", aspectRatio: "1/1", objectFit: "cover", borderRadius: 14 }} />
            : <div style={{ width: 220, maxWidth: "100%", aspectRatio: "1/1", borderRadius: 14, background: "#e8e2da", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 54, fontWeight: 800, color: "#fff" }}>{initials(r.customer)}</div>)}
          {quote}
        </div>
      );
      break;
    }
    case "photo_grid": {
      const photos = reviews.filter((r) => r.mediaUrl && !/\.(mp4|webm|mov)(\?|$)/i.test(r.mediaUrl)).slice(0, Math.max(st.columns || 4, 6));
      const cells = photos.length ? photos : Array.from({ length: st.columns || 6 }, () => null);
      const cols = device === "mobile" ? Math.min(st.columns || 4, 3) : st.columns || 4;
      inner = (
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: st.gap ?? 8 }}>
          {cells.map((r, i) => r
            ? <img key={i} src={r.mediaUrl} alt="" style={{ width: "100%", aspectRatio: st.aspectRatio || "1/1", objectFit: "cover", borderRadius: st.radius ?? 8, display: "block" }} />
            : <div key={i} style={{ aspectRatio: st.aspectRatio || "1/1", borderRadius: st.radius ?? 8, background: "#ececec", display: "flex", alignItems: "center", justifyContent: "center", color: "#9a9a9a", fontSize: 18 }}>▧</div>)}
        </div>
      );
      break;
    }
    case "filter": {
      const radius = st.style === "pill" ? 20 : st.style === "square" ? 4 : 8;
      inner = (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: justify(st.align) }}>
          {[0, 5, 4, 3, 2, 1].map((n) => {
            const on = list.star === n;
            const label = n === 0 ? "All" : `${n} ★${st.showCounts ? ` (${breakdown[n] || 0})` : ""}`;
            return st.style === "underline"
              ? <button key={n} type="button" className="tr-chip" onClick={() => list.setStar(n)} style={{ padding: "6px 10px", background: "none", border: "none", borderBottom: `2.5px solid ${on ? st.accentColor || "#1a1a1a" : "transparent"}`, fontSize: 13, fontWeight: on ? 700 : 500, cursor: "pointer", color: "#1a1a1a" }}>{label}</button>
              : <button key={n} type="button" className="tr-chip" onClick={() => list.setStar(n)} style={{ padding: "5px 13px", borderRadius: radius, border: `1.5px solid ${on ? st.accentColor || "#1a1a1a" : "#e0e0e0"}`, background: on ? st.accentColor || "#1a1a1a" : "#fff", color: on ? "#fff" : "#333", fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}>{label}</button>;
          })}
        </div>
      );
      break;
    }
    case "sort": {
      const opts = [["newest", "Newest"], ["highest", "Highest rated"], ["lowest", "Lowest rated"]];
      inner = (
        <div style={{ display: "flex", justifyContent: justify(st.align) }}>
          {st.style === "tabs" ? (
            <div style={{ display: "inline-flex", gap: 2, border: "1.5px solid #e4e4e4", borderRadius: 8, padding: 2, background: "#f7f7f7" }}>
              {opts.map(([v, l]) => <button key={v} type="button" onClick={() => list.setSort(v)} style={{ padding: "6px 12px", border: "none", borderRadius: 6, fontSize: 12.5, fontWeight: 600, cursor: "pointer", background: list.sort === v ? "#fff" : "transparent", color: list.sort === v ? "#1a1a1a" : "#6b7280" }}>{l}</button>)}
            </div>
          ) : (
            <select className="tr-input" value={list.sort} onChange={(e) => list.setSort(e.target.value)} style={{ padding: "7px 10px", border: "1.5px solid #e0e0e0", borderRadius: 8, fontSize: 13, background: "#fff", color: "#333" }}>
              {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          )}
        </div>
      );
      break;
    }
    case "search": {
      const r = st.shape === "pill" ? 24 : st.shape === "square" ? 0 : 8;
      inner = (
        <div style={{ display: "flex", justifyContent: justify(st.align) }}>
          <input className="tr-input" type="search" value={list.query} onChange={(e) => list.setQuery(e.target.value)} placeholder={st.placeholder || "Search reviews"}
            style={{ width: "100%", maxWidth: 360, padding: "9px 14px", border: "1.5px solid #e0e0e0", borderRadius: r, fontSize: 14, outline: "none", boxSizing: "border-box" }} />
        </div>
      );
      break;
    }
    case "write_review":
      inner = <div style={{ display: "flex", justifyContent: justify(st.align) }}><BtnLike text={st.text || "Write a review"} bg={st.bg || "#1a1a1a"} color={st.color || "#fff"} radius={st.radius} size={st.size} outline={st.outline} fullWidth={st.fullWidth} /></div>;
      break;
    case "button":
      inner = <div style={{ display: "flex", justifyContent: justify(st.align) }}><BtnLike text={st.text || "Shop now"} bg={st.bg || "#1a1a1a"} color={st.color || "#fff"} radius={st.radius} size={st.size} outline={st.outline} fullWidth={st.fullWidth} /></div>;
      break;
    case "button_group":
      inner = (
        <div style={{ display: "flex", flexDirection: st.direction === "column" ? "column" : "row", gap: st.gap ?? 12, justifyContent: justify(st.align), alignItems: st.direction === "column" ? justify(st.align) : "center", flexWrap: "wrap" }}>
          <button type="button" className="tr-btn" style={{ padding: "9px 18px", borderRadius: st.btn1Radius ?? 8, background: st.btn1Bg || "#1a1a1a", color: st.btn1Color || "#fff", border: "none", fontSize: 13.5, fontWeight: 600 }}>{st.btn1Text || "Write a review"}</button>
          <button type="button" className="tr-btn" style={{ padding: "9px 18px", borderRadius: st.btn2Radius ?? 8, background: st.btn2Bg || "transparent", color: st.btn2Color || "#1a1a1a", border: `1.5px solid ${st.btn2Border || "#1a1a1a"}`, fontSize: 13.5, fontWeight: 600 }}>{st.btn2Text || "See all reviews"}</button>
        </div>
      );
      break;
    case "trust_badge": {
      const icon = st.iconType === "shield" ? "◆" : st.iconType === "star" ? "★" : "✓";
      const c = st.accentColor || "#1a1a1a";
      inner = (
        <div style={{ display: "flex", justifyContent: justify(st.align) }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: st.style === "inline" ? 0 : "7px 16px", borderRadius: st.style === "pill" || st.style === "solid" ? 24 : 10, background: st.style === "solid" ? c : st.style === "inline" || st.style === "outline" ? "transparent" : `${c}14`, border: st.style === "card" ? `1px solid ${c}33` : st.style === "outline" ? `1.5px solid ${c}` : undefined, color: st.style === "solid" ? "#fff" : c, fontSize: 13.5, fontWeight: 600 }}>
            <span>{icon}</span>{total} {st.text || "Verified reviews"}
          </span>
        </div>
      );
      break;
    }
    case "image": {
      const img = st.src
        ? <img src={st.src} alt={st.alt || ""} style={{ width: "100%", objectFit: st.objectFit || "cover", borderRadius: 8, display: "block" }} />
        : <div style={{ height: 160, borderRadius: 8, background: "#f1f1f1", border: "1.5px dashed #d4d4d4", display: "flex", alignItems: "center", justifyContent: "center", color: "#8a8a8a", fontSize: 13 }}>Add an image in the settings</div>;
      inner = img;
      break;
    }
    case "video":
      inner = st.src
        ? <video src={st.src} controls={!st.autoplay} autoPlay={!!st.autoplay} muted={st.muted !== false} loop={!!st.loop} playsInline style={{ width: "100%", aspectRatio: st.aspectRatio || "16/9", borderRadius: 8, background: "#000", display: "block" }} />
        : <div style={{ aspectRatio: st.aspectRatio || "16/9", borderRadius: 8, background: "#1a1a1a", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: 13 }}>Add a video link in the settings</div>;
      break;
    case "accordion":
      inner = <Accordion st={st} />;
      break;
    case "widget":
      inner = <WidgetPreview widgetKey={st.widgetKey} heading={String(st.heading || "").trim()} subheading={String(st.subheading || "").trim()} />;
      break;
    case "custom_html":
      // Shown here as the merchant typed it; scripts in it do not run in the editor.
      inner = <div className="tr-custom-html" dangerouslySetInnerHTML={{ __html: String(st.html || "").replace(/<script[\s\S]*?<\/script>/gi, "") }} />;
      break;
    default:
      inner = <div style={{ fontSize: 12, color: "#8a8a8a" }}>Unknown block: {block.type}</div>;
  }

  return <div className={`tr-block tr-block-${block.type}`} data-tr-block={block.id} style={boxStyle(st)}>{inner}</div>;
}
