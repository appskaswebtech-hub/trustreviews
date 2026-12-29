// /app/template-gallery — ready-made "My Custom Design" layouts. "Use this
// template" copies one into the store's own designs (Advanced plan, like the
// Page Builder itself). Previews are layout sketches, not real or sample reviews.
import { useEffect } from "react";
import { Link, useFetcher, useLoaderData, useNavigate } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import { galleryCards, galleryTemplate } from "../utils/templateGallery";
import { useActionFeedback } from "../utils/useActionFeedback";
import { BRAND } from "../utils/brand";

const C = { bg: "#F1F1F1", card: "#FFFFFF", border: "#e3e3e3", text: BRAND.navy, body: "#344054", muted: "#5C5F62" };

export async function loader({ request }) {
  const { session } = await authenticate.admin(request);
  return { isPro: await hasAdvancedAccess(session.shop), templates: galleryCards() };
}

export async function action({ request }) {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;
  if (!(await hasAdvancedAccess(shop))) return { ok: false, message: "Templates are part of the Advanced plan." };
  const form = await request.formData();
  const tpl = galleryTemplate(String(form.get("id") || ""));
  if (!tpl) return { ok: false, message: "This template isn't available." };
  try {
    const mine = await db.widgetTemplate.findMany({ where: { shop }, select: { name: true, isDefault: true } });
    const names = new Set(mine.map((t) => t.name));
    let name = tpl.name;
    for (let n = 2; names.has(name); n++) name = `${tpl.name} (${n})`;
    const isDefault = !mine.some((t) => t.isDefault); // first design becomes the active one
    await db.widgetTemplate.create({ data: { shop, name, blocks: tpl.build(tpl.accent), isDefault }, select: { id: true } });
    return { ok: true, message: isDefault ? `"${name}" added and set as your active design` : `"${name}" added to your designs`, installed: name };
  } catch (error) {
    console.error("[template-gallery]", error?.message);
    return { ok: false, message: "The template couldn't be added. Please try again." };
  }
}

// ── Layout sketch ──────────────────────────────────────────────────────────
const bar = (w, h = 6, color = "#d9dce1") => <div style={{ width: w, height: h, borderRadius: 3, background: color }} />;
function Cards({ layout, cols }) {
  const n = layout === "list" || layout === "compact" ? 3 : Math.min(Number(cols) || 3, 4) * (layout === "masonry" ? 2 : 1);
  const columns = layout === "list" || layout === "compact" ? 1 : Math.min(Number(cols) || 3, 4);
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: 4 }}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} style={{ border: "1px solid #e3e3e3", borderRadius: 4, padding: 4, height: layout === "compact" ? 10 : layout === "masonry" ? 18 + (i % 3) * 8 : 26, display: "flex", flexDirection: "column", gap: 3 }}>
          {bar("60%", 3)}{layout !== "compact" && bar("90%", 3, "#eceef1")}
        </div>
      ))}
    </div>
  );
}
function SketchBlock({ block, accent }) {
  switch (block.type) {
    case "heading": return bar("45%", 8, "#9aa1ab");
    case "paragraph": return bar("80%", 4);
    case "divider": return <div style={{ height: 1, background: "#e4e7ec" }} />;
    case "spacer": return <div style={{ height: 6 }} />;
    case "summary": return <div style={{ display: "flex", gap: 4, alignItems: "center" }}>{bar(14, 10, "#c4c9d0")}<span style={{ color: accent, fontSize: 9, letterSpacing: 1 }}>★★★★★</span></div>;
    case "progress_bars": return <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>{[90, 60, 30, 15, 8].map((w) => <div key={w} style={{ height: 3, background: "#eceef1" }}><div style={{ width: `${w}%`, height: 3, background: accent }} /></div>)}</div>;
    case "stats_row": return <div style={{ display: "flex", gap: 4 }}>{[0, 1, 2].map((i) => <div key={i} style={{ flex: 1, height: 14, background: "#f2f4f7", borderRadius: 3 }} />)}</div>;
    case "review_list": return <Cards layout={block.layout} cols={block.cols} />;
    case "slider": return <div style={{ display: "flex", gap: 4, alignItems: "center" }}><span style={{ fontSize: 8, color: "#9aa1ab" }}>‹</span>{[0, 1, 2].map((i) => <div key={i} style={{ flex: 1, height: 22, border: "1px solid #e3e3e3", borderRadius: 4 }} />)}<span style={{ fontSize: 8, color: "#9aa1ab" }}>›</span></div>;
    case "testimonial": return <div style={{ padding: 6, background: "#f7f7f8", borderRadius: 4, display: "flex", flexDirection: "column", gap: 3, alignItems: "center" }}><span style={{ color: accent, fontSize: 14, lineHeight: 1 }}>❝</span>{bar("70%", 4)}{bar("50%", 4)}</div>;
    case "photo_grid": return <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 3 }}>{Array.from({ length: 5 }, (_, i) => <div key={i} style={{ aspectRatio: "1/1", background: "#e4e7ec", borderRadius: 2 }} />)}</div>;
    case "filter": case "sort": case "search": return <div style={{ display: "flex", gap: 3 }}>{bar(28, 8, "#eceef1")}{block.type === "filter" && bar(20, 8, "#eceef1")}</div>;
    case "write_review": case "button_group": case "trust_badge": return <div style={{ display: "flex", gap: 4 }}><div style={{ width: 40, height: 10, borderRadius: 3, background: accent }} />{block.type === "button_group" && <div style={{ width: 40, height: 10, borderRadius: 3, border: `1px solid ${accent}` }} />}</div>;
    case "two_col": case "three_col":
      return (
        <div style={{ display: "flex", gap: 6 }}>
          {block.columns.map((col, i) => (
            <div key={i} style={{ flex: block.type === "two_col" && i === 1 && block.columns.length === 2 ? 1.6 : 1, display: "flex", flexDirection: "column", gap: 5 }}>
              {col.map((child, j) => <SketchBlock key={j} block={child} accent={accent} />)}
            </div>
          ))}
        </div>
      );
    default: return bar("70%", 6);
  }
}

function TemplateCard({ tpl, isPro, fetcher }) {
  const busy = fetcher.state !== "idle" && fetcher.formData?.get("id") === tpl.id;
  return (
    <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 16, overflow: "hidden", display: "flex", flexDirection: "column" }}>
      <div aria-hidden="true" style={{ background: "#fafafa", borderBottom: `1px solid ${C.border}`, padding: 14, height: 190, overflow: "hidden" }}>
        <div style={{ background: "#fff", borderRadius: 8, padding: 10, display: "flex", flexDirection: "column", gap: 7, boxShadow: "0 1px 0 rgba(26,26,26,.07), 0 0 0 1px rgba(26,26,26,.02)" }}>
          {tpl.outline.map((block, i) => <SketchBlock key={i} block={block} accent={tpl.accent} />)}
        </div>
      </div>
      <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10, flex: 1 }}>
        <div style={{ fontSize: 16, fontWeight: 700, color: C.text }}>{tpl.name}</div>
        <div style={{ fontSize: 13, color: C.body, lineHeight: 1.5, flex: 1 }}>{tpl.description}</div>
        <div>
          {isPro ? (
            <s-button variant="primary" loading={busy ? "" : undefined} onClick={() => fetcher.submit({ id: tpl.id }, { method: "post" })}>
              Use this template
            </s-button>
          ) : (
            <s-badge>Advanced plan</s-badge>
          )}
        </div>
      </div>
    </div>
  );
}

export default function TemplateGallery() {
  const { isPro, templates } = useLoaderData();
  const fetcher = useFetcher();
  const navigate = useNavigate();
  useActionFeedback(fetcher.data, { success: "Template added" });
  useEffect(() => {
    if (fetcher.data?.ok) navigate("/app/customize");
  }, [fetcher.data, navigate]);

  return (
    <div style={{ minHeight: "100vh", background: C.bg }}>
      <div style={{
        fontFamily: "var(--app-font-family)", maxWidth: 1100, margin: "0 auto",
        padding: "32px 24px 56px", display: "flex", flexDirection: "column", gap: 20, boxSizing: "border-box",
      }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: "-0.02em", color: C.text }}>Template gallery</h1>
          <p style={{ margin: "4px 0 0", fontSize: 15, color: C.muted }}>
            Ready-made layouts for your reviews page. Pick one, then change colors, text and blocks in the Page Builder. Your store&apos;s real reviews fill it in.
          </p>
        </div>
        {!isPro && (
          <s-banner tone="info">
            Templates use the Page Builder, which is part of the Advanced plan. <Link to="/app/billing">See plans</Link>
          </s-banner>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 20 }}>
          {templates.map((tpl) => <TemplateCard key={tpl.id} tpl={tpl} isPro={isPro} fetcher={fetcher} />)}
        </div>
      </div>
    </div>
  );
}
