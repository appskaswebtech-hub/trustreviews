import { useLoaderData, Link, useActionData, useSubmit, useNavigation } from "react-router";
import { useState, useEffect, useMemo } from "react";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { useAdminT } from "../utils/adminTranslations";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import { BRAND } from "../utils/brand";
import { confirmDialog } from "../utils/dialogs";
import { useActionFeedback } from "../utils/useActionFeedback";
import ProBadge from "../components/ProBadge";
import { BLOCK_DEFS } from "../utils/builderBlocks";
import BuilderEditor from "../components/pageBuilder/BuilderEditor";
import { WIDGET_BLOCKS } from "../utils/builderBlocks";
import { unsavedWidgetSettings } from "../utils/widgetKeyDefaults";

export async function loader({ request }) {
  const { session } = await authenticate.admin(request);
  let templates = [], dbError = null, customCardHTML = "", customCardCSS = "", isPro = false;
  let widgetDesigns = {};
  let realReviews = [], realStats = { avg: 0, total: 0, breakdown: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } };
  try {
    const [tpls, ls, pro, store] = await Promise.all([
      db.widgetTemplate.findMany({ where: { shop: session.shop }, orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }], select: { id: true, shop: true, name: true, blocks: true, isDefault: true, createdAt: true, updatedAt: true } }),
      db.reviewListSettings.findUnique({ where: { shop: session.shop } }),
      hasAdvancedAccess(session.shop),
      db.store.findUnique({ where: { shop: session.shop }, select: { id: true } }),
    ]);
    templates = await withDesignCode(tpls);
    widgetDesigns = await loadWidgetDesigns(session.shop);
    customCardHTML = ls?.customCardHTML || "";
    customCardCSS  = ls?.customCardCSS  || "";
    isPro = pro;

    // Real data for the builder's preview — so the canvas reflects this
    // shop's own reviews instead of the same hardcoded sample for everyone.
    if (store) {
      const [reviews, agg, ratingGroups] = await Promise.all([
        db.review.findMany({
          where: { storeId: store.id, status: "approved" },
          select: { id: true, rating: true, comment: true, customer: true, title: true, mediaUrl: true, createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 24,
        }),
        db.review.aggregate({
          where: { storeId: store.id, status: "approved" },
          _avg: { rating: true }, _count: { rating: true },
        }),
        db.review.groupBy({
          by: ["rating"], where: { storeId: store.id, status: "approved" }, _count: { rating: true },
        }),
      ]);
      realReviews = reviews;
      const total = agg._count.rating || 0;
      const breakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
      ratingGroups.forEach((g) => { breakdown[g.rating] = g._count.rating; });
      realStats = { avg: agg._avg.rating || 0, total, breakdown };
    }
  } catch { dbError = "Database not ready. Run: npx prisma db push"; }
  return { templates, dbError, customCardHTML, customCardCSS, isPro, realReviews, realStats, widgetDesigns };
}

// Adds each design's CSS/JS. Read on their own so the page still loads
// before `prisma db push` has added the columns.
async function withDesignCode(tpls) {
  if (!tpls.length) return tpls;
  try {
    const rows = await db.widgetTemplate.findMany({ where: { id: { in: tpls.map((t) => t.id) } }, select: { id: true, customCss: true, customJs: true } });
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    return tpls.map((t) => ({ ...t, customCss: byId[t.id]?.customCss || "", customJs: byId[t.id]?.customJs || "" }));
  } catch {
    return tpls;
  }
}

// Model defaults of the Widget table, used for widgets the shop never saved.
const WIDGET_ROW_DEFAULTS = {
  accentColor: "#6B1A2C", starColor: "#F59E0B", starGap: 2, textAlign: "left", summaryPosition: "left", showWriteReviewBtn: false,
  showHelpfulVoting: true, backgroundColor: "#FFFFFF", cardBackground: "#FFFFFF", textColor: "#333333", borderColor: "#E5E5E5",
  mutedTextColor: "#888888", headingColor: "#333333", writeBtnColor: "#333333", showHeading: true, fontFamily: "inherit",
  headingSize: 32, reviewSize: 16, metaSize: 13, showVerified: true, showAvatar: true, showDate: true, showShadow: true,
  maxReviews: 6, columns: 3, showArrows: true, showDots: true, autoplay: true, slidesPerView: 1, paddingTop: 40, paddingBottom: 40,
  cardPadding: 16, cardGap: 16, borderRadius: 10, minRating: 1, perPage: 5, floatingSide: "left",
};

// Saved design of each app widget the builder can place, for its preview.
async function loadWidgetDesigns(shop) {
  const keys = WIDGET_BLOCKS.map((w) => w.key);
  let rows = [];
  try { rows = await db.widget.findMany({ where: { shop, widgetKey: { in: keys } } }); } catch { rows = []; }
  const out = {};
  for (const key of keys) {
    const row = rows.find((r) => r.widgetKey === key);
    const base = { ...WIDGET_ROW_DEFAULTS, ...(unsavedWidgetSettings(key) || {}) };
    const src = row || base;
    const settings = {};
    for (const k of Object.keys(WIDGET_ROW_DEFAULTS)) settings[k] = src[k] ?? WIDGET_ROW_DEFAULTS[k];
    out[key] = { style: src.defaultStyle || base.defaultStyle || "dark_grid", heading: row?.heading || "", settings };
  }
  return out;
}

export async function action({ request }) {
  const { session } = await authenticate.admin(request);
  const fd = await request.formData();
  const type = fd.get("actionType");
  const shop = session.shop;
  if (type === "delete") {
    await db.widgetTemplate.deleteMany({ where: { id: fd.get("id"), shop } });
    return { deleted: true, message: "Template deleted" };
  }
  if (type === "setDefault") {
    const id = fd.get("id");
    await db.widgetTemplate.updateMany({ where: { shop }, data: { isDefault: false } });
    await db.widgetTemplate.updateMany({ where: { id, shop }, data: { isDefault: true } });
    const tpl = await db.widgetTemplate.findFirst({ where: { id, shop }, select: { name: true } });
    return { activated: tpl?.name || "Template", message: `"${tpl?.name || "Template"}" is now active` };
  }
  if (type === "saveBuilder") {
    const isPro = await hasAdvancedAccess(shop);
    if (!isPro) return { saveError: "The Page Builder requires the Advanced plan.", error: "The Page Builder requires the Advanced plan." };

    const name = fd.get("name") || "My Design";
    const blocks = JSON.parse(fd.get("blocks") || "[]");
    const id = fd.get("id") || null;
    const publish = fd.get("publish") === "1";
    const customCss = String(fd.get("customCss") || "").slice(0, 100000);
    const customJs = String(fd.get("customJs") || "").slice(0, 100000);
    let savedId = id;
    let codeWarning = null;
    try {
      if (id) {
        // updateMany (not update) so a mismatched/stale id from the client fails
        // quietly with count:0 instead of throwing "Record not found" and losing
        // the save entirely — also scopes by shop so an id can never write into
        // another store's template.
        const result = await db.widgetTemplate.updateMany({ where: { id, shop }, data: { name, blocks } });
        if (!result.count) return { saveError: "Could not find that design to update — it may have been deleted.", error: "Could not find that design to update — it may have been deleted." };
      } else {
        const created = await db.widgetTemplate.create({ data: { shop, name, blocks }, select: { id: true } });
        savedId = created.id;
      }
      // Saved on its own: until `prisma db push` adds the columns, the design
      // still saves and only its CSS/JS are skipped.
      try {
        await db.widgetTemplate.updateMany({ where: { id: savedId, shop }, data: { customCss: customCss || null, customJs: customJs || null } });
      } catch {
        if (customCss || customJs) codeWarning = "The design was saved, but its CSS and JavaScript were not (database update needed).";
      }
      // Publish: this design becomes the one the "My Custom Design" block shows.
      if (publish) {
        await db.widgetTemplate.updateMany({ where: { shop }, data: { isDefault: false } });
        await db.widgetTemplate.updateMany({ where: { id: savedId, shop }, data: { isDefault: true } });
      }
    } catch (err) {
      return { saveError: "Could not save: " + (err?.message || "unknown error"), error: "Could not save: " + (err?.message || "unknown error") };
    }
    if (codeWarning) return { savedBuilder: true, templateId: savedId, published: publish, saveError: codeWarning, error: codeWarning };
    return { savedBuilder: true, templateId: savedId, published: publish, message: publish ? `"${name}" saved and published` : "Design saved" };
  }
  if (type === "saveCustomHtml") {
    const html = fd.get("customCardHTML") || "";
    const css  = fd.get("customCardCSS")  || "";
    try {
      await db.reviewListSettings.upsert({ where: { shop }, create: { shop, customCardHTML: html, customCardCSS: css }, update: { customCardHTML: html, customCardCSS: css } });
    } catch { return { htmlError: "Database not ready.", error: "Could not save — database not ready." }; }
    return { savedCustomHtml: true, message: "Custom card design saved" };
  }
  if (type === "clearCustomHtml") {
    try { await db.reviewListSettings.upsert({ where: { shop }, create: { shop, customCardHTML: null, customCardCSS: null }, update: { customCardHTML: null, customCardCSS: null } }); } catch {}
    return { clearedCustomHtml: true, message: "Custom card design cleared" };
  }
  return null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────
const C = { accent: BRAND.blue, accentL: BRAND.blueLight, bg: "#F1F1F1", surface: "#fff", border: "#e3e3e3", text: BRAND.navy, muted: "#5C5F62", onAccent: BRAND.onBlue, accentText: BRAND.blueText };

// Builder preview data: this shop's approved reviews, or clearly labelled
// sample reviews while the shop has none (editor only, never the storefront).
const SAMPLE_REVIEWS = [
  { id: "s1", customer: "Sample customer A", rating: 5, title: "Exactly as described", comment: "Sample review text. Your real reviews show here once you have some.", createdAt: "2026-12-17" },
  { id: "s2", customer: "Sample customer B", rating: 5, title: "Buying again", comment: "Sample review text. Your real reviews show here once you have some.", createdAt: "2026-12-12" },
  { id: "s3", customer: "Sample customer C", rating: 4, title: "Very good", comment: "Sample review text. Your real reviews show here once you have some.", createdAt: "2026-12-08" },
  { id: "s4", customer: "Sample customer D", rating: 5, title: "Perfect gift", comment: "Sample review text. Your real reviews show here once you have some.", createdAt: "2026-11-29" },
  { id: "s5", customer: "Sample customer E", rating: 3, title: "Decent", comment: "Sample review text. Your real reviews show here once you have some.", createdAt: "2026-11-21" },
  { id: "s6", customer: "Sample customer F", rating: 5, title: "Worth it", comment: "Sample review text. Your real reviews show here once you have some.", createdAt: "2026-11-15" },
];
function builderPreviewData(realReviews, realStats) {
  if (realStats?.total > 0 && realReviews?.length) {
    return { reviews: realReviews, avg: realStats.avg, total: realStats.total, breakdown: realStats.breakdown, sample: false };
  }
  const breakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  SAMPLE_REVIEWS.forEach((r) => { breakdown[r.rating] += 1; });
  const avg = SAMPLE_REVIEWS.reduce((n, r) => n + r.rating, 0) / SAMPLE_REVIEWS.length;
  return { reviews: SAMPLE_REVIEWS, avg, total: SAMPLE_REVIEWS.length, breakdown, sample: true };
}

// ── Paywall ───────────────────────────────────────────────────────────────────
function PaywallPage() {
  return (
    <div style={{ textAlign:"center", padding:"60px 24px", maxWidth:500, margin:"0 auto" }} className="tr-app-routes-app-customize-div-224">
      <div style={{ fontSize:12, fontWeight:600, letterSpacing:"0.06em", textTransform:"uppercase", color:C.accentText, marginBottom:14 }} className="tr-app-routes-app-customize-div-225">Locked</div>
      <div style={{ fontSize:22, fontWeight:600, color:C.text, marginBottom:8 }} className="tr-app-routes-app-customize-div-226">Page Builder — Advanced Plan</div>
      <div style={{ fontSize:13.5, color:C.muted, lineHeight:1.75, marginBottom:28 }} className="tr-app-routes-app-customize-div-227">Visual drag-and-drop builder with full design control — spacing, typography, colors, column layouts, and 20+ block types.</div>
      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10, marginBottom:32, textAlign:"left" }} className="tr-app-routes-app-customize-div-228">
        {["20+ block types","2 & 3 column layouts","Full padding & margin controls","Typography: font, size, weight","Border, shadow, radius","Progress bars & stat counters","Review slider & photo grid","Testimonial spotlight blocks"].map(f => (
          <div key={f} style={{ display:"flex", gap:8, alignItems:"flex-start", fontSize:12.5, color:"#374151" }} className="tr-app-routes-app-customize-div-229">
            <span style={{ color:"#059669", fontSize:13, flexShrink:0 }} className="tr-app-routes-app-customize-span-230">✓</span>{f}
          </div>
        ))}
      </div>
      <Link to="/app/billing" style={{ display:"inline-flex", padding:"13px 32px", borderRadius:10, fontSize:14, fontWeight:600, background:C.accent, color:C.onAccent, textDecoration:"none", boxShadow:"0 3px 12px rgba(107,26,44,.3)" }}>Upgrade to Advanced — $9.99/mo</Link>
      <div style={{ fontSize:11.5, color:C.muted, marginTop:12 }} className="tr-app-routes-app-customize-div-231">10-day free trial · Cancel anytime</div>
    </div>
  );
}

// ── Template Card ─────────────────────────────────────────────────────────────
function TemplateCard({ tpl, onEdit, onActivate, onDelete }) {
  const blocks = Array.isArray(tpl.blocks) ? tpl.blocks : [];
  const [copied, setCopied] = useState(false);
  function copyId() {
    navigator.clipboard.writeText(tpl.id).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }).catch(() => {});
  }
  return (
    <div style={{ background:C.surface, borderRadius:16, border:`2px solid ${tpl.isDefault?C.accent:C.border}`, overflow:"hidden", position:"relative" }} className="tr-app-routes-app-customize-div-232">
      {tpl.isDefault && <div style={{ position:"absolute", top:10, right:10, zIndex:2, background:C.accent, color:C.onAccent, fontSize:9, fontWeight:600, padding:"3px 9px", borderRadius:20, textTransform:"uppercase" }} className="tr-app-routes-app-customize-div-233">Active</div>}
      <div style={{ height:140, background:"#f9fafb", padding:14, display:"flex", flexDirection:"column", gap:5, overflow:"hidden" }} className="tr-app-routes-app-customize-div-234">
        {blocks.slice(0,5).map((b,i) => {
          const def = BLOCK_DEFS[b.type];
          return <div key={i} style={{ display:"flex", alignItems:"center", gap:6, padding:"3px 8px", background:"#fff", borderRadius:5, border:`1px solid ${C.border}` }} className="tr-app-routes-app-customize-div-235"><span style={{ fontSize:10 }} className="tr-app-routes-app-customize-span-236">{def?.icon||"◻"}</span><span style={{ fontSize:9.5, fontWeight:600, color:C.muted }} className="tr-app-routes-app-customize-span-237">{def?.label||b.type}</span></div>;
        })}
        {blocks.length>5 && <div style={{ fontSize:9.5, color:C.muted }} className="tr-app-routes-app-customize-div-238">+{blocks.length-5} more</div>}
        {blocks.length===0 && <div style={{ fontSize:11, color:C.muted }} className="tr-app-routes-app-customize-div-239">Legacy template</div>}
      </div>
      <div style={{ padding:"12px 14px", borderTop:`1px solid ${C.border}` }} className="tr-app-routes-app-customize-div-240">
        <div style={{ fontSize:13, fontWeight:600, color:C.text, marginBottom:4 }} className="tr-app-routes-app-customize-div-241">{tpl.name||"Untitled"}</div>
        <button
          onClick={copyId}
          title="Copy this template's ID to pin a specific 'Custom Template' block to it in Theme Editor"
          style={{ display:"flex", alignItems:"center", gap:5, marginBottom:10, padding:0, border:"none", background:"none", cursor:"pointer", fontSize:10.5, color:C.muted, fontFamily:"monospace" }}
         className="tr-app-routes-app-customize-button-242">
          {copied ? "Copied!" : `ID: ${tpl.id.slice(0, 10)}…`}
        </button>
        <div style={{ display:"flex", gap:7 }} className="tr-app-routes-app-customize-div-243">
          <button onClick={onEdit} style={{ flex:1, padding:7, borderRadius:8, fontSize:12, fontWeight:600, border:`1.5px solid ${C.border}`, background:"#fff", cursor:"pointer", color:C.text }} className="tr-app-routes-app-customize-button-244">Edit</button>
          {!tpl.isDefault && <button onClick={onActivate} style={{ flex:1, padding:7, borderRadius:8, fontSize:12, fontWeight:600, border:`1.5px solid ${C.accent}`, background:C.accent, cursor:"pointer", color:C.onAccent }} className="tr-app-routes-app-customize-button-245">Activate</button>}
          <button onClick={onDelete} style={{ padding:"7px 10px", borderRadius:8, fontSize:12, border:"1.5px solid #fecaca", background:"#fff0f0", cursor:"pointer", color:"#dc2626" }} className="tr-app-routes-app-customize-button-246">✕</button>
        </div>
      </div>
    </div>
  );
}

// ── Custom HTML Editor ────────────────────────────────────────────────────────
const DEFAULT_CARD_HTML = `<div class="tr-card" id="review-{{id}}">
  <div class="tr-card__header">
    <div class="tr-card__avatar">{{initials}}</div>
    <div class="tr-card__meta">
      <span class="tr-card__name">{{customer}}</span>
      {{verified}}
    </div>
    <span class="tr-card__date">{{date}}</span>
  </div>
  <div class="tr-card__stars">{{stars}}</div>
  {{titleBlock}}
  <p class="tr-card__body">{{comment}}</p>
  {{media}}{{reply}}
  <div class="tr-card__footer">
    <button class="helpful-btn" onclick="likeReview({{id}})">✓ Helpful ({{helpful}})</button>
  </div>
</div>`.trim();

const DEFAULT_CARD_CSS = `.tr-card{background:#fff;border:1px solid #e4e4e4;border-radius:12px;padding:18px;font-family:inherit}
.tr-card__header{display:flex;align-items:center;gap:10px;margin-bottom:10px}
.tr-card__avatar{width:38px;height:38px;border-radius:50%;background:#6B1A2C;color:#fff;display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:800;flex-shrink:0}
.tr-card__meta{flex:1;display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.tr-card__name{font-size:14px;font-weight:700;color:#1a1a1a}
.tr-card__date{font-size:11px;color:#6b7280;margin-left:auto}
.tr-verified{font-size:10px;background:#f0fdf4;color:#059669;padding:2px 7px;border-radius:20px;border:1px solid #bbf7d0;font-weight:700}
.tr-card__stars{display:flex;gap:2px;margin-bottom:8px}
.tr-star{font-size:15px;color:#6B1A2C}
.tr-star--empty{color:#e0e0e0}
.tr-card__title{font-size:14px;font-weight:700;color:#1a1a1a;margin-bottom:6px}
.tr-card__body{font-size:14px;color:#333;line-height:1.65;margin:0 0 10px}
.tr-card__footer{display:flex;gap:10px;margin-top:12px;border-top:1px solid #e4e4e4;padding-top:10px}
.tr-card__footer .helpful-btn{background:none;border:none;cursor:pointer;font-size:11px;color:#6b7280}`;

const SAMPLE = { id:1, customer:"Sarah Mitchell", initials:"SM", rating:5, comment:"Absolutely love this product!", title:"Amazing quality", date:"Dec 12, 2024", helpful:14 };

function renderSampleCard(tmpl, css) {
  const stars = [1,2,3,4,5].map(i => `<span class="tr-star${i<=SAMPLE.rating?"":" tr-star--empty"}">★</span>`).join("");
  const html = tmpl.replace(/\{\{id\}\}/g,SAMPLE.id).replace(/\{\{customer\}\}/g,SAMPLE.customer).replace(/\{\{initials\}\}/g,SAMPLE.initials).replace(/\{\{rating\}\}/g,SAMPLE.rating).replace(/\{\{stars\}\}/g,stars).replace(/\{\{comment\}\}/g,SAMPLE.comment).replace(/\{\{title\}\}/g,SAMPLE.title).replace(/\{\{titleBlock\}\}/g,`<div class="tr-card__title">${SAMPLE.title}</div>`).replace(/\{\{date\}\}/g,SAMPLE.date).replace(/\{\{verified\}\}/g,'<span class="tr-verified">✓ Verified</span>').replace(/\{\{helpful\}\}/g,SAMPLE.helpful).replace(/\{\{reply\}\}/g,"").replace(/\{\{media\}\}/g,"");
  return `<style>body{margin:0;padding:16px;font-family:sans-serif}${css}</style>${html}`;
}

function CustomHtmlEditor({ initialHtml, initialCss, onSave, onClear, justSaved, justCleared, saveError }) {
  const t = useAdminT();
  const [html, setHtml]       = useState(initialHtml || "");
  const [css, setCss]         = useState(initialCss  || "");
  const [showRef, setShowRef] = useState(false);
  useEffect(() => { setHtml(initialHtml || ""); }, [initialHtml]);
  useEffect(() => { setCss(initialCss   || ""); }, [initialCss]);

  const previewSrc = renderSampleCard(html || DEFAULT_CARD_HTML, css || DEFAULT_CARD_CSS);
  const TA   = { width:"100%", fontFamily:"monospace", fontSize:12, lineHeight:1.6, border:"1.5px solid #e4e4e4", borderRadius:8, padding:"10px 12px", resize:"vertical", outline:"none", boxSizing:"border-box", background:"#1e293b", color:"#e2e8f0" };
  const TH   = { background:"#f3f4f6", padding:"7px 10px", textAlign:"left", fontWeight:600, color:"#5C5F62", fontSize:11, borderBottom:"1px solid #e4e4e4" };
  const TD   = { padding:"7px 10px", borderBottom:"1px solid #f3f4f6", verticalAlign:"top" };
  const CODE = { fontFamily:"monospace", background:"#f3f4f6", padding:"1px 5px", borderRadius:4, fontSize:11 };

  function handleExport() {
    [["trust-reviews-card.html",DEFAULT_CARD_HTML,"text/html"],["trust-reviews-card.css",DEFAULT_CARD_CSS,"text/css"]].forEach(([fn,content,mime]) => {
      const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([content],{type:mime})); a.download=fn; document.body.appendChild(a); a.click(); document.body.removeChild(a);
    });
  }

  return (
    <div className="tr-app-routes-app-customize-div-247">
      <div style={{ background:"#eff6ff", border:"1.5px solid #bfdbfe", borderRadius:12, padding:"14px 18px", marginBottom:20 }} className="tr-app-routes-app-customize-div-248">
        <div style={{ fontSize:13, fontWeight:600, color:"#1e40af", marginBottom:4 }} className="tr-app-routes-app-customize-div-249">Custom HTML Card Template</div>
        <div style={{ fontSize:12.5, color:"#1e3a8a", lineHeight:1.6 }} className="tr-app-routes-app-customize-div-250">Write your own HTML layout using <code style={{ ...CODE, background:"#dbeafe" }} className="tr-app-routes-app-customize-code-251">{"{{placeholder}}"}</code> tags.</div>
      </div>
      {justSaved   && <div style={{ background:"#f0fdf4", border:"1.5px solid #bbf7d0", borderRadius:10, padding:"11px 16px", marginBottom:14, fontSize:13, fontWeight:600, color:"#166534" }} className="tr-app-routes-app-customize-div-252">✓ Template saved.</div>}
      {justCleared && <div style={{ background:"#f9fafb", border:"1.5px solid #e4e4e4", borderRadius:10, padding:"11px 16px", marginBottom:14, fontSize:13, color:"#5C5F62" }} className="tr-app-routes-app-customize-div-253">Cleared — reverted to default.</div>}
      {saveError   && <div style={{ background:"#fff0f0", border:"1.5px solid #fecaca", borderRadius:10, padding:"11px 16px", marginBottom:14, fontSize:13, color:"#dc2626" }} className="tr-app-routes-app-customize-div-254">{saveError}</div>}
      <div style={{ display:"flex", gap:18, marginBottom:16, alignItems:"flex-start" }} className="tr-app-routes-app-customize-div-255">
        <div style={{ flex:"0 0 52%", minWidth:0, display:"flex", flexDirection:"column", gap:12 }} className="tr-app-routes-app-customize-div-256">
          <div className="tr-app-routes-app-customize-div-257">
            <div style={{ fontSize:11, fontWeight:600, color:C.muted, textTransform:"uppercase", marginBottom:5 }} className="tr-app-routes-app-customize-div-258">HTML Template</div>
            <textarea value={html} onChange={e => setHtml(e.target.value)} placeholder={DEFAULT_CARD_HTML} rows={16} style={{ ...TA, minHeight:250 }} spellCheck={false}  className="tr-app-routes-app-customize-textarea-259"/>
          </div>
          <div className="tr-app-routes-app-customize-div-260">
            <div style={{ fontSize:11, fontWeight:600, color:C.muted, textTransform:"uppercase", marginBottom:5 }} className="tr-app-routes-app-customize-div-261">CSS</div>
            <textarea value={css} onChange={e => setCss(e.target.value)} placeholder={DEFAULT_CARD_CSS} rows={12} style={{ ...TA, minHeight:190 }} spellCheck={false}  className="tr-app-routes-app-customize-textarea-262"/>
          </div>
        </div>
        <div style={{ flex:1, minWidth:0 }} className="tr-app-routes-app-customize-div-263">
          <div style={{ fontSize:11, fontWeight:600, color:C.muted, textTransform:"uppercase", marginBottom:5 }} className="tr-app-routes-app-customize-div-264">Live Preview</div>
          <iframe key={previewSrc.length} srcDoc={previewSrc} sandbox="" style={{ width:"100%", minHeight:460, border:"1.5px solid #e4e4e4", borderRadius:10, background:"#f9fafb", display:"block" }} title="preview"  className="tr-app-routes-app-customize-iframe-265"/>
        </div>
      </div>
      <div style={{ border:"1px solid #e4e4e4", borderRadius:10, marginBottom:16, overflow:"hidden" }} className="tr-app-routes-app-customize-div-266">
        <button onClick={() => setShowRef(!showRef)} style={{ width:"100%", display:"flex", alignItems:"center", justifyContent:"space-between", padding:"10px 14px", background:"#f9fafb", border:"none", cursor:"pointer", fontSize:12.5, fontWeight:600, color:C.text }} className="tr-app-routes-app-customize-button-267">
          <span className="tr-app-routes-app-customize-span-268">{"{{placeholder}}"} Reference</span><span style={{ fontSize:10 }} className="tr-app-routes-app-customize-span-269">{showRef?"▲":"▼"}</span>
        </button>
        {showRef && (
          <table style={{ width:"100%", borderCollapse:"collapse", fontSize:12 }} className="tr-app-routes-app-customize-table-270">
            <thead className="tr-app-routes-app-customize-thead-271"><tr className="tr-app-routes-app-customize-tr-272"><th style={TH} className="tr-app-routes-app-customize-th-273">Placeholder</th><th style={TH} className="tr-app-routes-app-customize-th-274">Value</th></tr></thead>
            <tbody className="tr-app-routes-app-customize-tbody-275">
              {[["{{id}}","Review ID"],["{{customer}}","Reviewer name"],["{{initials}}","Initials (SM)"],["{{rating}}","Star count 1–5"],["{{stars}}","Star HTML spans"],["{{comment}}","Review body"],["{{title}}","Title text"],["{{titleBlock}}","Title div or empty"],["{{date}}","Formatted date"],["{{verified}}","Verified badge"],["{{helpful}}","Helpful count"],["{{reply}}","Store reply or empty"],["{{media}}","Image/video or empty"]].map(([ph,desc]) => (
                <tr key={ph} className="tr-app-routes-app-customize-tr-276"><td style={TD} className="tr-app-routes-app-customize-td-277"><code style={CODE} className="tr-app-routes-app-customize-code-278">{ph}</code></td><td style={{ ...TD, color:"#374151", fontSize:11.5 }} className="tr-app-routes-app-customize-td-279">{desc}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div style={{ display:"flex", gap:10, flexWrap:"wrap", alignItems:"center" }} className="tr-app-routes-app-customize-div-280">
        <button onClick={handleExport} style={{ padding:"8px 16px", borderRadius:8, fontSize:12.5, fontWeight:600, border:"1.5px solid #e4e4e4", background:"#fff", cursor:"pointer", color:C.text }} className="tr-app-routes-app-customize-button-281">↓ Export Default</button>
        <button onClick={() => { setHtml(DEFAULT_CARD_HTML); setCss(DEFAULT_CARD_CSS); }} style={{ padding:"8px 16px", borderRadius:8, fontSize:12.5, fontWeight:600, border:"1.5px solid #e4e4e4", background:"#fff", cursor:"pointer", color:C.text }} className="tr-app-routes-app-customize-button-282">Load Default</button>
        {(initialHtml||initialCss) && <button onClick={onClear} style={{ padding:"8px 16px", borderRadius:8, fontSize:12.5, fontWeight:600, border:"1.5px solid #fecaca", background:"#fff0f0", cursor:"pointer", color:"#dc2626" }} className="tr-app-routes-app-customize-button-283">✕ Clear</button>}
        <div style={{ flex:1 }}  className="tr-app-routes-app-customize-div-284"/>
        <button onClick={() => onSave(html, css)} disabled={!html.trim()} style={{ padding:"9px 26px", borderRadius:8, fontSize:13, fontWeight:600, border:"none", cursor:html.trim()?"pointer":"not-allowed", background:html.trim()?C.accent:"#d1d5db", color:C.onAccent }} className="tr-app-routes-app-customize-button-285">{t.save}</button>
      </div>
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function CustomizePage() {
  const { templates, dbError, customCardHTML, customCardCSS, isPro, realReviews, realStats, widgetDesigns } = useLoaderData();
  const actionData = useActionData();
  const submit     = useSubmit();
  const t = useAdminT();
  useActionFeedback(actionData);

  const [activeTab,       setActiveTab]       = useState("builder");
  const [builderOpen,     setBuilderOpen]     = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);

  const navigation = useNavigation();
  const builderSaving = navigation.state !== "idle" && navigation.formData?.get("actionType") === "saveBuilder";
  const previewData = useMemo(() => builderPreviewData(realReviews, realStats), [realReviews, realStats]);

  // The editor stays open after Save. A new design gets its id from the
  // first save, so later saves update it instead of making copies.
  useEffect(() => {
    if (actionData?.savedBuilder && actionData.templateId) {
      setEditingTemplate((tpl) => ({ ...(tpl || {}), id: actionData.templateId }));
    }
  }, [actionData]);

  function openBuilder(tpl = null) { setEditingTemplate(tpl); setBuilderOpen(true); }

  function handleSaveBuilder(name, blocks, { publish = false, css = "", js = "" } = {}) {
    const fd = new FormData();
    fd.append("actionType", "saveBuilder"); fd.append("name", name); fd.append("blocks", JSON.stringify(blocks));
    fd.append("customCss", css); fd.append("customJs", js);
    if (editingTemplate?.id) fd.append("id", editingTemplate.id);
    if (publish) fd.append("publish", "1");
    submit(fd, { method: "post" });
  }

  function handleActivate(id) {
    const fd = new FormData(); fd.append("actionType", "setDefault"); fd.append("id", id);
    submit(fd, { method: "post" });
  }

  async function handleDelete(id) {
    if (!(await confirmDialog("This template will be deleted.", { title: "Delete template?", confirmLabel: "Delete", destructive: true }))) return;
    const fd = new FormData(); fd.append("actionType", "delete"); fd.append("id", id);
    submit(fd, { method: "post" });
  }

  function handleSaveCustomHtml(html, css) {
    const fd = new FormData(); fd.append("actionType", "saveCustomHtml"); fd.append("customCardHTML", html); fd.append("customCardCSS", css);
    submit(fd, { method: "post" });
  }

  function handleClearCustomHtml() {
    const fd = new FormData(); fd.append("actionType", "clearCustomHtml");
    submit(fd, { method: "post" });
  }

  if (builderOpen) {
    return (
      <BuilderEditor
        key={editingTemplate?.blocks ? editingTemplate.id : "new"}
        template={editingTemplate}
        onSave={handleSaveBuilder}
        onBack={() => setBuilderOpen(false)}
        previewData={previewData}
        widgets={widgetDesigns}
        saving={builderSaving}
        saveError={builderSaving ? null : actionData?.saveError}
      />
    );
  }

  return (
    // <div style={{ maxWidth:1100, margin:"0 auto", padding:"32px 24px", background:C.bg, minHeight:"100vh", fontFamily:"inherit" }} className="tr-app-routes-app-customize-div-286">
    //   <div style={{ display:"flex", gap:4, marginBottom:28, borderBottom:`2px solid ${C.border}` }} className="tr-app-routes-app-customize-div-287">
    //     {[{ key:"builder", label:"Page Builder" },{ key:"custom-html", label:"Custom HTML" }].map(({ key, label }) => (
    //       <button key={key} onClick={() => setActiveTab(key)} style={{ padding:"9px 22px", border:"none", cursor:"pointer", fontSize:13.5, fontWeight:600, background:"none", borderBottom:`3px solid ${activeTab===key?C.accent:"transparent"}`, color:activeTab===key?C.accent:C.muted, marginBottom:-2, transition:"color .15s" }} className="tr-app-routes-app-customize-button-288">{label}</button>
    //     ))}
    //   </div>

    //   {activeTab === "custom-html" && (
    //     <CustomHtmlEditor initialHtml={customCardHTML} initialCss={customCardCSS} onSave={handleSaveCustomHtml} onClear={handleClearCustomHtml} justSaved={!!actionData?.savedCustomHtml} justCleared={!!actionData?.clearedCustomHtml} saveError={actionData?.htmlError} />
    //   )}

    //   {activeTab === "builder" && (
    //     isPro ? (
    //       <div className="tr-app-routes-app-customize-div-289">
    //         {dbError && (
    //           <div style={{ background:"#fff7ed", border:"1.5px solid #fed7aa", borderRadius:12, padding:"14px 18px", marginBottom:20, display:"flex", gap:12, alignItems:"flex-start" }} className="tr-app-routes-app-customize-div-290">
    //             <div className="tr-app-routes-app-customize-div-291"><div style={{ fontSize:13.5, fontWeight:600, color:"#9a3412", marginBottom:4 }} className="tr-app-routes-app-customize-div-292">Database table missing</div><code style={{ display:"inline-block", padding:"6px 12px", background:"#1e293b", color:"#e2e8f0", borderRadius:7, fontSize:12, fontFamily:"monospace" }} className="tr-app-routes-app-customize-code-293">npx prisma db push</code></div>
    //           </div>
    //         )}
    //         {actionData?.activated && (
    //           <div style={{ display:"flex", alignItems:"center", gap:14, background:"#f0fdf4", border:"1.5px solid #bbf7d0", borderRadius:12, padding:"14px 18px", marginBottom:20 }} className="tr-app-routes-app-customize-div-294">
    //             <span style={{ fontSize:18, color:"#166534" }} className="tr-app-routes-app-customize-span-295">✓</span>
    //             <div style={{ fontSize:13.5, fontWeight:600, color:"#166534" }} className="tr-app-routes-app-customize-div-296">"{actionData.activated}" is now active</div>
    //           </div>
    //         )}
    //         <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:24 }} className="tr-app-routes-app-customize-div-297">
    //           <div className="tr-app-routes-app-customize-div-298">
    //             <h1 style={{ fontSize:22, fontWeight:600, color:C.text, margin:0 }} className="tr-app-routes-app-customize-h1-299">{t.customizeTitle}</h1>
    //             <p style={{ fontSize:13, color:C.muted, margin:"4px 0 0" }} className="tr-app-routes-app-customize-p-300">20+ blocks · 2 & 3 column layouts · Full spacing, typography & style controls</p>
    //           </div>
    //           <button onClick={() => openBuilder(null)} style={{ padding:"10px 24px", borderRadius:10, fontSize:13.5, fontWeight:600, background:C.accent, color:"#fff", border:"none", cursor:"pointer" }} className="tr-app-routes-app-customize-button-301">+ New Design</button>
    //         </div>

    //         {templates.length === 0 ? (
    //           <div style={{ textAlign:"center", padding:"80px 20px", background:C.surface, borderRadius:18, border:`2px dashed ${C.border}` }} className="tr-app-routes-app-customize-div-302">
    //             <div style={{ fontSize:17, fontWeight:600, color:C.text, marginBottom:6 }} className="tr-app-routes-app-customize-div-303">No designs yet</div>
    //             <div style={{ fontSize:13, color:C.muted, marginBottom:24 }} className="tr-app-routes-app-customize-div-304">Create your first review widget layout.</div>
    //             <button onClick={() => openBuilder(null)} style={{ padding:"11px 28px", borderRadius:10, fontSize:13.5, fontWeight:600, background:C.accent, color:"#fff", border:"none", cursor:"pointer" }} className="tr-app-routes-app-customize-button-305">+ Create First Design</button>
    //           </div>
    //         ) : (
    //           <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(260px, 1fr))", gap:20 }} className="tr-app-routes-app-customize-div-306">
    //             {templates.map(tpl => <TemplateCard key={tpl.id} tpl={tpl} onEdit={() => openBuilder(tpl)} onActivate={() => handleActivate(tpl.id)} onDelete={() => handleDelete(tpl.id)} />)}
    //             <button onClick={() => openBuilder(null)} style={{ minHeight:220, borderRadius:16, border:`2px dashed ${C.border}`, background:C.surface, cursor:"pointer", color:C.muted, fontSize:13, fontWeight:600, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:8 }} className="tr-app-routes-app-customize-button-307">
    //               <span style={{ fontSize:30 }} className="tr-app-routes-app-customize-span-308">＋</span>New Design
    //             </button>
    //           </div>
    //         )}
    //       </div>
    //     ) : <PaywallPage />
    //   )}
    // </div>
    <div
  style={{
    width: "100%",
    maxWidth: 1200,
    margin: "0 auto",
    padding: "clamp(18px, 3vw, 34px) clamp(14px, 3vw, 28px)",
    background:
      "#F1F1F1",
    minHeight: "100vh",
    fontFamily: "inherit",
    boxSizing: "border-box",
  }}
  className="tr-app-routes-app-customize-div-286"
>
  <style>{`
    .tr-customize-tabs::-webkit-scrollbar{
      display:none;
    }

    .tr-customize-tab-btn:hover{
      background:#EAF3FE !important;
      color:#10224A !important;
    }

    .tr-customize-primary-btn:hover{
      transform:translateY(-1px);
      box-shadow:0 9px 22px rgba(16,34,74,.22) !important;
    }

    .tr-customize-new-card:hover{
      border-color:#2A74C9 !important;
      background:#F5F9FF !important;
      transform:translateY(-2px);
      box-shadow:0 12px 26px rgba(16,34,74,.08) !important;
    }

    @media(max-width:767px){
      .tr-app-routes-app-customize-div-286{
        padding:14px !important;
      }

      .tr-customize-tabs{
        width:100% !important;
        display:grid !important;
        grid-template-columns:1fr 1fr !important;
      }

      .tr-customize-tab-btn{
        width:100% !important;
        justify-content:center !important;
        padding:10px 8px !important;
      }

      .tr-customize-builder-header{
        flex-direction:column !important;
        align-items:stretch !important;
      }

      .tr-customize-builder-header-content{
        width:100% !important;
      }

      .tr-customize-new-design-main{
        width:100% !important;
        min-height:44px !important;
      }

      .tr-customize-template-grid{
        grid-template-columns:1fr !important;
        gap:14px !important;
      }

      .tr-customize-empty-state{
        padding:44px 18px !important;
      }

      .tr-customize-create-first{
        width:100% !important;
        min-height:44px !important;
      }

      .tr-customize-alert{
        align-items:flex-start !important;
      }

      .tr-customize-html-wrap{
        width:100% !important;
        overflow-x:auto !important;
      }
    }

    @media(max-width:420px){
      .tr-app-routes-app-customize-div-286{
        padding:12px !important;
      }

      .tr-customize-tabs{
        gap:4px !important;
        padding:4px !important;
      }

      .tr-customize-tab-btn{
        font-size:12px !important;
      }

      .tr-customize-builder-header{
        padding:17px 15px !important;
        border-radius:15px !important;
      }

      .tr-customize-empty-state{
        padding:38px 14px !important;
      }

      .tr-customize-new-card{
        min-height:180px !important;
      }
    }
  `}</style>

  {/* Tabs */}
  <div
    style={{
      display: "flex",
      gap: 5,
      marginBottom: 24,
      padding: 5,
      width: "fit-content",
      maxWidth: "100%",
      background: "rgba(255,255,255,.92)",
      border: "1px solid #E3E3E3",
      borderRadius: 13,
      boxShadow: "0 7px 20px rgba(16,34,74,.06)",
      overflowX: "auto",
      boxSizing: "border-box",
    }}
    className="tr-app-routes-app-customize-div-287 tr-customize-tabs"
  >
    {[
      {
        key: "builder",
        label: "Page Builder",
        icon: (
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
          >
            <rect
              x="4"
              y="4"
              width="6"
              height="6"
              rx="1.2"
              stroke="currentColor"
              strokeWidth="1.8"
            />
            <rect
              x="14"
              y="4"
              width="6"
              height="6"
              rx="1.2"
              stroke="currentColor"
              strokeWidth="1.8"
            />
            <rect
              x="4"
              y="14"
              width="6"
              height="6"
              rx="1.2"
              stroke="currentColor"
              strokeWidth="1.8"
            />
            <rect
              x="14"
              y="14"
              width="6"
              height="6"
              rx="1.2"
              stroke="currentColor"
              strokeWidth="1.8"
            />
          </svg>
        ),
      },
      {
        key: "custom-html",
        label: "Custom HTML",
        icon: (
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
          >
            <path
              d="M8 8L4 12L8 16"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M16 8L20 12L16 16"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M14 5L10 19"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
          </svg>
        ),
      },
    ].map(({ key, label, icon }) => (
      <button
        key={key}
        onClick={() => setActiveTab(key)}
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 7,
          padding: "9px 17px",
          border: "none",
          cursor: "pointer",
          fontSize: 13,
          fontWeight: 750,
          background:
            activeTab === key
              ? "linear-gradient(135deg,#EDF5FF,#E4F0F7)"
              : "transparent",
          color:
            activeTab === key
              ? "#10224A"
              : "#5C5F62",
          borderRadius: 9,
          boxShadow:
            activeTab === key
              ? "0 4px 11px rgba(16,34,74,.08)"
              : "none",
          transition: "all .18s ease",
          whiteSpace: "nowrap",
        }}
        className="tr-app-routes-app-customize-button-288 tr-customize-tab-btn"
      >
        {icon}
        {label}
        {key === "builder" && <ProBadge size="sm" style={{ marginLeft: 0 }} />}
      </button>
    ))}
  </div>

  {activeTab === "custom-html" && (
    <div
      className="tr-customize-html-wrap"
      style={{
        width: "100%",
      }}
    >
      <CustomHtmlEditor
        initialHtml={customCardHTML}
        initialCss={customCardCSS}
        onSave={handleSaveCustomHtml}
        onClear={handleClearCustomHtml}
        justSaved={!!actionData?.savedCustomHtml}
        justCleared={!!actionData?.clearedCustomHtml}
        saveError={actionData?.htmlError}
      />
    </div>
  )}

  {activeTab === "builder" &&
    (isPro ? (
      <div className="tr-app-routes-app-customize-div-289">

        {/* Database error */}
        {dbError && (
          <div
            style={{
              background:
                "linear-gradient(135deg,#FFF8EF,#FFFCF8)",
              border: "1px solid #F0CFAD",
              borderRadius: 13,
              padding: "13px 15px",
              marginBottom: 16,
              display: "flex",
              gap: 11,
              alignItems: "flex-start",
              boxShadow: "0 5px 16px rgba(154,52,18,.045)",
            }}
            className="tr-app-routes-app-customize-div-290 tr-customize-alert"
          >
            <span
              style={{
                width: 34,
                height: 34,
                borderRadius: 9,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#A65126",
                background: "#FFF0E3",
                border: "1px solid #F2D3B8",
                flexShrink: 0,
              }}
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
              >
                <path
                  d="M12 4L21 20H3L12 4Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <path
                  d="M12 9V14"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
                <circle cx="12" cy="17" r="1" fill="currentColor" />
              </svg>
            </span>

            <div
              className="tr-app-routes-app-customize-div-291"
              style={{
                minWidth: 0,
              }}
            >
              <div
                style={{
                  fontSize: 13.5,
                  fontWeight: 750,
                  color: "#96421F",
                  marginBottom: 6,
                }}
                className="tr-app-routes-app-customize-div-292"
              >
                Database table missing
              </div>

              <code
                style={{
                  display: "inline-block",
                  maxWidth: "100%",
                  padding: "7px 11px",
                  background: "#203343",
                  color: "#EAF3FE",
                  borderRadius: 7,
                  fontSize: 11.5,
                  fontFamily: "monospace",
                  overflowX: "auto",
                  boxSizing: "border-box",
                }}
                className="tr-app-routes-app-customize-code-293"
              >
                npx prisma db push
              </code>
            </div>
          </div>
        )}

        {/* Activated message */}
        {actionData?.activated && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              background:
                "linear-gradient(135deg,#F1F9F4,#FCFEFD)",
              border: "1px solid #CAE5D5",
              borderRadius: 13,
              padding: "12px 15px",
              marginBottom: 16,
              boxShadow: "0 5px 15px rgba(43,112,74,.04)",
            }}
            className="tr-app-routes-app-customize-div-294 tr-customize-alert"
          >
            <span
              style={{
                width: 32,
                height: 32,
                borderRadius: "50%",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                background: "#E1F2E8",
                color: "#3C7657",
                border: "1px solid #C9E4D4",
                flexShrink: 0,
              }}
              className="tr-app-routes-app-customize-span-295"
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
              >
                <path
                  d="M7 12.5L10.2 15.5L17 8.5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>

            <div
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: "#3B7053",
                lineHeight: 1.45,
              }}
              className="tr-app-routes-app-customize-div-296"
            >
              "{actionData.activated}" is now active
            </div>
          </div>
        )}

        {/* Page header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 18,
            marginBottom: 22,
            padding: "clamp(18px,3vw,25px)",
            background:
              "linear-gradient(135deg,#FFFFFF 0%,#F7FAFF 100%)",
            border: "1px solid #E3E3E3",
            borderRadius: 18,
            boxShadow: "0 10px 28px rgba(16,34,74,.065)",
            position: "relative",
            overflow: "hidden",
            boxSizing: "border-box",
          }}
          className="tr-app-routes-app-customize-div-297 tr-customize-builder-header"
        >
          <div
            style={{
              position: "absolute",
              width: 150,
              height: 150,
              borderRadius: "50%",
              background: "rgba(213,230,251,.38)",
              right: -60,
              top: -85,
              pointerEvents: "none",
            }}
          />

          <div
            className="tr-app-routes-app-customize-div-298 tr-customize-builder-header-content"
            style={{
              flex: "1 1 350px",
              minWidth: 0,
              position: "relative",
              zIndex: 1,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 9,
                marginBottom: 7,
              }}
            >
              <span
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: "#EDF5FF",
                  border: "1px solid #E3E3E3",
                  color: "#10224A",
                  flexShrink: 0,
                }}
              >
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                >
                  <path
                    d="M4 5H20V19H4V5Z"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M4 9H20M9 9V19"
                    stroke="currentColor"
                    strokeWidth="1.7"
                  />
                </svg>
              </span>

              <h1
                style={{
                  fontSize: "clamp(22px,3vw,29px)",
                  fontWeight: 800,
                  color: "#10224A",
                  margin: 0,
                  letterSpacing: "-.035em",
                  lineHeight: 1.15,
                }}
                className="tr-app-routes-app-customize-h1-299"
              >
                {t.customizeTitle}
              </h1>
            </div>

            <p
              style={{
                fontSize: "clamp(12.5px,1.6vw,13.5px)",
                color: "#5C5F62",
                margin: 0,
                lineHeight: 1.65,
                maxWidth: 660,
              }}
              className="tr-app-routes-app-customize-p-300"
            >
              20+ blocks · 2 & 3 column layouts · Full spacing, typography & style controls
            </p>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", position: "relative", zIndex: 1 }}>
          <Link
            to="/app/template-gallery"
            style={{
              minHeight: 42, padding: "10px 18px", borderRadius: 10, fontSize: 13, fontWeight: 750,
              background: "#fff", color: "#303030", border: "1px solid #d4d4d4", textDecoration: "none",
              display: "inline-flex", alignItems: "center", justifyContent: "center", whiteSpace: "nowrap", boxSizing: "border-box",
            }}
          >
            Browse templates
          </Link>
          <button
            onClick={() => openBuilder(null)}
            style={{
              minHeight: 42,
              padding: "10px 18px",
              borderRadius: 10,
              fontSize: 13,
              fontWeight: 750,
              background:
                "#303030",
              color: "#fff",
              border: "none",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 7,
              boxShadow: "0 7px 18px rgba(16,34,74,.18)",
              whiteSpace: "nowrap",
              transition: "all .18s ease",
              position: "relative",
              zIndex: 1,
            }}
            className="tr-app-routes-app-customize-button-301 tr-customize-new-design-main tr-customize-primary-btn"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
            >
              <path
                d="M12 5V19M5 12H19"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            New Design
          </button>
          </div>
        </div>

        {templates.length === 0 ? (
          /* Empty state */
          <div
            style={{
              textAlign: "center",
              padding: "clamp(55px,8vw,84px) clamp(18px,4vw,30px)",
              background:
                "linear-gradient(145deg,#FFFFFF 0%,#F7FAFF 100%)",
              borderRadius: 20,
              border: "1.5px dashed #B9D7F8",
              boxShadow: "0 10px 28px rgba(16,34,74,.045)",
              position: "relative",
              overflow: "hidden",
            }}
            className="tr-app-routes-app-customize-div-302 tr-customize-empty-state"
          >
            <div
              style={{
                width: 62,
                height: 62,
                margin: "0 auto 17px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 18,
                color: "#10224A",
                background:
                  "linear-gradient(135deg,#EDF5FF,#DCEBFC)",
                border: "1px solid #E3E3E3",
                boxShadow: "0 8px 20px rgba(16,34,74,.08)",
              }}
            >
              <svg
                width="27"
                height="27"
                viewBox="0 0 24 24"
                fill="none"
              >
                <rect
                  x="4"
                  y="4"
                  width="16"
                  height="16"
                  rx="2"
                  stroke="currentColor"
                  strokeWidth="1.7"
                />
                <path
                  d="M12 8V16M8 12H16"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            </div>

            <div
              style={{
                fontSize: "clamp(18px,2.5vw,21px)",
                fontWeight: 800,
                color: "#10224A",
                marginBottom: 7,
                letterSpacing: "-.02em",
              }}
              className="tr-app-routes-app-customize-div-303"
            >
              No designs yet
            </div>

            <div
              style={{
                fontSize: 13,
                color: "#5C5F62",
                margin: "0 auto 22px",
                lineHeight: 1.6,
                maxWidth: 380,
              }}
              className="tr-app-routes-app-customize-div-304"
            >
              Create your first review widget layout.
            </div>

            <button
              onClick={() => openBuilder(null)}
              style={{
                minHeight: 42,
                padding: "10px 20px",
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 750,
                background:
                  "#303030",
                color: "#FFFFFF",
                border: "none",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 7,
                boxShadow: "0 7px 18px rgba(16,34,74,.18)",
                transition: "all .18s ease",
              }}
              className="tr-app-routes-app-customize-button-305 tr-customize-create-first tr-customize-primary-btn"
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
              >
                <path
                  d="M12 5V19M5 12H19"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
              Create First Design
            </button>
          </div>
        ) : (
          /* Designs */
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit,minmax(min(100%,280px),1fr))",
              gap: "clamp(14px,2vw,20px)",
              alignItems: "stretch",
            }}
            className="tr-app-routes-app-customize-div-306 tr-customize-template-grid"
          >
            {templates.map((tpl) => (
              <TemplateCard
                key={tpl.id}
                tpl={tpl}
                onEdit={() => openBuilder(tpl)}
                onActivate={() => handleActivate(tpl.id)}
                onDelete={() => handleDelete(tpl.id)}
              />
            ))}

            <button
              onClick={() => openBuilder(null)}
              style={{
                minHeight: 220,
                borderRadius: 17,
                border: "1.5px dashed #B9D2E3",
                background:
                  "linear-gradient(145deg,#FFFFFF,#F5F9FF)",
                cursor: "pointer",
                color: "#648198",
                fontSize: 13,
                fontWeight: 750,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 10,
                padding: 20,
                boxSizing: "border-box",
                transition: "all .18s ease",
              }}
              className="tr-app-routes-app-customize-button-307 tr-customize-new-card"
            >
              <span
                style={{
                  width: 48,
                  height: 48,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 14,
                  color: "#10224A",
                  background: "#EDF5FF",
                  border: "1px solid #E3E3E3",
                  boxShadow: "0 6px 15px rgba(16,34,74,.07)",
                }}
                className="tr-app-routes-app-customize-span-308"
              >
                <svg
                  width="21"
                  height="21"
                  viewBox="0 0 24 24"
                  fill="none"
                >
                  <path
                    d="M12 5V19M5 12H19"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                  />
                </svg>
              </span>

              <span>New Design</span>

              <span
                style={{
                  fontSize: 11,
                  color: "#91A6B6",
                  fontWeight: 500,
                  lineHeight: 1.4,
                }}
              >
                Create another review layout
              </span>
            </button>
          </div>
        )}
      </div>
    ) : (
      <PaywallPage />
    ))}
</div>
  );
}
