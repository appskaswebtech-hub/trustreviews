import { useEffect, useState } from "react";
import AlertBanner from "../components/AlertBanner";
import SaveBar from "../components/SaveBar";
import { notify } from "../utils/dialogs";
import { Link, useFetcher, useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { SHELL_C } from "../components/WidgetCustomizeShell";
import { useAdminT } from "../utils/adminTranslations";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import AdvancedPaywall from "../components/AdvancedPaywall";
import ProBadge from "../components/ProBadge";
import StarBadgeSettings, { DEFAULT_BADGE_SETTINGS } from "../components/StarBadgeSettings";

// ─── Loader ────────────────────────────────────────────────────────────────────
export async function loader({ request }) {
  const { session } = await authenticate.admin(request);

  const [store, customCode, isPro, badgeSettings] = await Promise.all([
    prisma.store.findUnique({ where: { shop: session.shop }, select: { language: true } }),
    prisma.storeCustomCode.findUnique({ where: { shop: session.shop } }),
    hasAdvancedAccess(session.shop),
    prisma.widgetSettings.findUnique({ where: { shop: session.shop } }),
  ]);

  return {
    shop: session.shop,
    apiKey: process.env.SHOPIFY_API_KEY || "",
    lang: store?.language || "en",
    customCss: customCode?.customCss || "",
    customJs:  customCode?.customJs  || "",
    isPro,
    badgeSettings: badgeSettings || DEFAULT_BADGE_SETTINGS,
    initialTab: new URL(request.url).searchParams.get("tab") || "snippets",
  };
}

// ─── Action ────────────────────────────────────────────────────────────────────
export async function action({ request }) {
  const { session } = await authenticate.admin(request);
  const body = await request.json();

  if (body.actionType === "language") {
    await prisma.store.upsert({
      where:  { shop: session.shop },
      update: { language: body.language },
      create: { shop: session.shop, language: body.language },
    });
    return { success: true };
  }

  if (body.actionType === "custom-code") {
    const isPro = await hasAdvancedAccess(session.shop);
    if (!isPro) return { success: false, message: "Custom CSS/JS requires the Advanced plan." };

    await prisma.storeCustomCode.upsert({
      where:  { shop: session.shop },
      update: { customCss: body.css, customJs: body.js },
      create: { shop: session.shop, customCss: body.css, customJs: body.js },
    });
    return { success: true };
  }

  if (body.actionType === "badge-settings") {
    const data = {
      starColor: body.starColor || "#F59E0B", starSize: Number(body.starSize) || 15,
      countColor: body.countColor || "#5C5F62", countFontSize: Number(body.countFontSize) || 12,
      showEmpty: Boolean(body.showEmpty), borderRadius: Number(body.borderRadius) || 0,
      background: body.background || "#FFFFFF", widgetStyle: body.widgetStyle || "compact",
      secondaryStat: body.secondaryStat || "",
    };
    await prisma.widgetSettings.upsert({
      where:  { shop: session.shop },
      update: data,
      create: { shop: session.shop, ...data },
    });
    return { success: true };
  }

  return { success: false };
}

// ─── Constants ─────────────────────────────────────────────────────────────────
const LANG_LABELS = {
  en: "English",  hi: "हिंदी",     es: "Español",
  fr: "Français", de: "Deutsch",   it: "Italiano",
  pt: "Português", nl: "Nederlands", ar: "العربية",
  zh: "中文",      ja: "日本語",     ru: "Русский",
  tr: "Türkçe",   pl: "Polski",    ko: "한국어",
};

const TABS = [
  { id: "snippets", icon: "⟨/⟩" },
  { id: "language", icon: "⊙"  },
  { id: "code",     icon: "✦"   },
  { id: "settings", icon: "⚙"   },
];

const SNIPPETS = [
  {
    id: "inline-rating",
    title: "Inline Star Rating",
    icon: "★",
    accentColor: "#F59E0B",
    bgColor: "#fffbe6",
    code: `<div data-trust-product-id="{{ product.id }}"></div>`,
    description:
      "Renders a compact star badge wherever you paste it — on collection cards, inside headings, under prices. Can be placed in any Liquid file.",
    prerequisite: "Requires the 'Inline Star Rating' block added to the same page template in Theme Editor. Add it once; paste the snippet as many times as needed.",
    preview: (
      <div style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "10px 16px", background: "#fffbe6", borderRadius: 10, border: "1px solid #fde68a" }} className="tr-app-routes-app-custom-code-div-1">
        {[1, 2, 3, 4, 5].map((i) => (
          <span key={i} style={{ fontSize: 22, color: i <= 4 ? "#F59E0B" : "#ddd", lineHeight: 1 }} className="tr-app-routes-app-custom-code-span-2">★</span>
        ))}
        <span style={{ fontSize: 14, color: "#555", marginLeft: 4 }} className="tr-app-routes-app-custom-code-span-3">4.6 out of 5 based on 1,634 reviews</span>
      </div>
    ),
  },
  {
    id: "review-count",
    title: "Review Count Badge",
    icon: "#",
    accentColor: "#2852FF",
    bgColor: "#eaf0ff",
    code: `<span data-trust-count="{{ product.id }}"></span>`,
    description:
      "Shows only the review count as a number — e.g. '1,634 reviews'. Great for embedding inside product title sections or near the price.",
    prerequisite: "Requires the 'Inline Star Rating' block added to the same page template. The count badge is handled by the same script.",
    preview: (
      <div style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", background: "#eaf0ff", borderRadius: 10, border: "1px solid #c7c3fb" }} className="tr-app-routes-app-custom-code-div-4">
        <span style={{ fontSize: 13, fontWeight: 600, color: "#2852FF" }} className="tr-app-routes-app-custom-code-span-5">1,634</span>
        <span style={{ fontSize: 13, color: "#5C5F62" }} className="tr-app-routes-app-custom-code-span-6">reviews</span>
      </div>
    ),
  },
];

// ─── Sub-components ────────────────────────────────────────────────────────────
// Manual install steps for the review widget div (shown on the dashboard after
// "Install Widget" before that button opened the Theme Editor walkthrough).
const WIDGET_DIV = '<div data-trust-product-id="{{ product.id }}"></div>';
const MANUAL_STEPS = [
  { n: 1, title: "Go to Theme Editor", body: <>Navigate to <strong>Online Store → Themes</strong> and click <strong>Customize</strong> on your active theme.</> },
  { n: 2, title: "Find Your Product Template", body: <>In the theme editor, navigate to <strong>Products → Default Product</strong>.</> },
  { n: 3, title: "Edit Code", body: <>Click <strong>⋮</strong> → <strong>Edit code</strong>. Find <code style={{ background: "#EAF3FE", padding: "2px 6px", borderRadius: 4 }}>sections/main-product.liquid</code></> },
  { n: 4, title: "Paste the Widget Code", body: null },
  { n: 5, title: "Save & Preview", body: <>Click <strong>Save</strong>, then view any product page to see your review widget live.</> },
];

function ManualInstallGuide() {
  const [copied, setCopied] = useState(false);

  const copy = () => {
    navigator.clipboard?.writeText(WIDGET_DIV).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div style={{
      marginTop: 20, background: SHELL_C.surface, borderRadius: 16,
      border: `1px solid ${SHELL_C.border}`, padding: "18px 20px",
      boxShadow: "0 1px 4px rgba(0,0,0,.05)",
    }}>
      <div style={{ fontSize: 16, fontWeight: 600, color: SHELL_C.text }}>Manual install (Edit code)</div>
      <div style={{ fontSize: 14, color: SHELL_C.muted, marginTop: 2, marginBottom: 18, lineHeight: 1.4 }}>
        Prefer code over the Theme Editor block? Paste the widget div straight into your product template.
      </div>

      {MANUAL_STEPS.map(({ n, title, body }) => (
        <div key={n} style={{ marginBottom: n === MANUAL_STEPS.length ? 0 : 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8, fontSize: 15, fontWeight: 600, color: SHELL_C.text }}>
            <span style={{
              width: 26, height: 26, borderRadius: "50%", background: "#D5E6FB", color: "#10224A",
              display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700, flexShrink: 0,
            }}>{n}</span>
            {title}
          </div>
          {body ? (
            <p style={{ fontSize: 13.5, color: SHELL_C.muted, margin: "0 0 0 36px", lineHeight: 1.6 }}>{body}</p>
          ) : (
            <div style={{
              marginLeft: 36, background: "#1e1e2e", borderRadius: 10, padding: "14px 16px",
              display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
            }}>
              <code style={{ fontSize: 14, color: "#a6e3a1", fontFamily: "monospace", wordBreak: "break-all", flex: 1 }}>
                {WIDGET_DIV}
              </code>
              <button
                onClick={copy}
                style={{
                  border: "none", borderRadius: 7, padding: "6px 14px", cursor: "pointer",
                  background: copied ? "#1f7a4d" : "#303030", color: "#fff", fontWeight: 600, fontSize: 13, flexShrink: 0,
                }}
              >
                {copied ? "✓ Copied!" : "Copy"}
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function TabBar({ active, onChange }) {
  const tr = useAdminT();
  // Mobile shows two tabs at a time; the arrow flips to the other pair.
  const PAGE = 2;
  const [tabPage, setTabPage] = useState(() => Math.max(0, Math.floor(TABS.findIndex((x) => x.id === active) / PAGE)));
  const lastPage = Math.ceil(TABS.length / PAGE) - 1;
  const TAB_LABELS = { snippets: tr.snippetsTab, language: tr.languageTab, code: tr.codeTab, settings: tr.settingsTab };
  return (
    // <div style={{
    //   display: "flex", gap: 4, padding: "16px 24px 0",
    //   borderBottom: `1px solid ${SHELL_C.border}`,
    //   background: SHELL_C.surface,
    // }} className="tr-app-routes-app-custom-code-div-7">
    //   {TABS.map((tab) => {
    //     const isActive = active === tab.id;
    //     return (
    //       <button
    //         key={tab.id}
    //         onClick={() => onChange(tab.id)}
    //         style={{
    //           border: "none", cursor: "pointer",
    //           padding: "9px 16px", borderRadius: "8px 8px 0 0",
    //           fontSize: 12.5, fontWeight: isActive ? 600 : 500,
    //           color: isActive ? SHELL_C.accent : SHELL_C.muted,
    //           background: isActive ? SHELL_C.bg : "transparent",
    //           borderBottom: isActive ? `2px solid ${SHELL_C.accent}` : "2px solid transparent",
    //           display: "flex", alignItems: "center", gap: 6,
    //           transition: "color .15s",
    //         }}
    //        className="tr-app-routes-app-custom-code-button-8">
    //         <span style={{ fontSize: 11 }} className="tr-app-routes-app-custom-code-span-9">{tab.icon}</span>
    //         {TAB_LABELS[tab.id]}
    //       </button>
    //     );
    //   })}
    // </div>
    <div
  className="tr-app-routes-app-custom-code-div-7"
  style={{
    display: "flex",
    gap: 6,
    padding: "12px 20px 0",
    borderBottom: "1px solid #D5E6FB",
    background: "linear-gradient(180deg,#FFFFFF 0%,#F8FBFF 100%)",
    // Tabs wrap onto a second row on narrow screens so every tab stays
    // visible (see the media query in the page's <style>).
    flexWrap: "wrap",
    maxWidth: "100%",
    boxSizing: "border-box",
  }}
>
  {TABS.map((tab, idx) => {
    const isActive = active === tab.id;
    const offPage = Math.floor(idx / PAGE) !== tabPage;

    return (
      <button
        key={tab.id}
        onClick={() => onChange(tab.id)}
        className={`tr-app-routes-app-custom-code-button-8${offPage ? " tr-tab-off" : ""}`}
        style={{
          border: "none",
          cursor: "pointer",
          flexShrink: 0,
          whiteSpace: "nowrap",
          padding: "9px 15px",
          borderRadius: "9px 9px 0 0",
          fontSize: 14,
          fontWeight: isActive ? 700 : 550,
          color: isActive ? "#10224A" : "#5C5F62",
          background: isActive ? "#FFFFFF" : "transparent",
          borderBottom: isActive
            ? "3px solid #2A74C9"
            : "3px solid transparent",
          display: "flex",
          alignItems: "center",
          gap: 7,
          transition: "all .16s ease",
          boxShadow: isActive
            ? "0 -2px 10px rgba(42,116,201,.06)"
            : "none",
        }}
      >
        <span
          className="tr-app-routes-app-custom-code-span-9"
          style={{
            width: 24,
            height: 24,
            borderRadius: 7,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 11,
            background: isActive ? "#D5E6FB" : "#EAF3FE",
            color: isActive ? "#10224A" : "#8DA7BC",
            border: isActive
              ? "1px solid rgba(42,116,201,.45)"
              : "1px solid #E3EDF4",
          }}
        >
          {tab.icon}
        </span>

        {TAB_LABELS[tab.id]}
        {tab.id === "code" && <ProBadge size="sm" style={{ marginLeft: 0 }} />}
      </button>
    );
  })}
  <button
    type="button"
    className="tr-tab-more"
    aria-label={tabPage < lastPage ? "Show more tabs" : "Show previous tabs"}
    onClick={() => setTabPage(tabPage < lastPage ? tabPage + 1 : 0)}
    style={{
      display: "none", border: "1px solid #D5E6FB", background: "#fff", color: "#10224A",
      borderRadius: 9, fontSize: 18, lineHeight: 1, cursor: "pointer", padding: "0 10px",
    }}
  >
    {tabPage < lastPage ? "›" : "‹"}
  </button>
</div>
  );
}

const ENGINE_SCRIPT = '<script src="/apps/review?type=widget-script" defer></script>';

// The snippets only render once the storefront script is on the page. The
// "Trust Reviews Engine" app embed loads it automatically; the tag below is the
// manual fallback for themes where the embed can't be used.
function EngineScriptCard({ shop, apiKey }) {
  const [copied, setCopied] = useState(false);
  const embedUrl = `https://${shop}/admin/themes/current/editor?context=apps&activateAppId=${encodeURIComponent(apiKey)}/app-embed`;
  const copy = () => {
    navigator.clipboard?.writeText(ENGINE_SCRIPT).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div style={{ marginBottom: 16, padding: "18px 20px", background: "#FFFFFF", border: "1px solid #D5E6FB", borderRadius: 14 }}>
      <div style={{ fontSize: 16, fontWeight: 700, color: "#10224A", marginBottom: 4 }}>Storefront script</div>
      <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "#4a4a4a", lineHeight: 1.5 }}>
        Snippets need this script on your store. Turn on the <strong>Trust Reviews Engine</strong> app embed and it
        loads automatically on every page. Open the Theme Editor, make sure the embed is on, then press Save.
      </p>
      <a href={embedUrl} target="_top" style={{ display: "inline-block", padding: "9px 16px", borderRadius: 9, background: "#303030", color: "#fff", fontWeight: 700, fontSize: 13, textDecoration: "none", marginBottom: 14 }}>
        Turn on in Theme Editor
      </a>
      <p style={{ margin: "0 0 6px", fontSize: 12.5, color: "#5C5F62" }}>
        Can't use app embeds? Paste this just before <code>&lt;/body&gt;</code> in <code>theme.liquid</code> instead:
      </p>
      <div style={{ display: "flex", gap: 8, alignItems: "stretch" }}>
        <code style={{ flex: 1, minWidth: 0, padding: "10px 12px", background: "#0F1B2D", color: "#E6EDF7", borderRadius: 8, fontSize: 12.5, overflowX: "auto", whiteSpace: "nowrap" }}>{ENGINE_SCRIPT}</code>
        <button type="button" onClick={copy} style={{ padding: "0 14px", borderRadius: 8, border: "1px solid #8A8A8A", background: "#fff", cursor: "pointer", fontWeight: 600, fontSize: 13 }}>
          {copied ? "✓ Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

function SnippetCard({ snippet, shop }) {
  const [copied, setCopied] = useState(false);

  const copy = () => {
    navigator.clipboard?.writeText(snippet.code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div style={{
      background: SHELL_C.surface, borderRadius: 16,
      border: `1px solid ${SHELL_C.border}`, overflow: "hidden",
      boxShadow: "0 1px 4px rgba(0,0,0,.05)",
    }} className="tr-app-routes-app-custom-code-div-10">
      {/* Header */}
      <div style={{
        padding: "16px 20px", borderBottom: `1px solid ${SHELL_C.border}`,
        display: "flex", alignItems: "center", gap: 10,
        background: snippet.bgColor,
      }} className="tr-app-routes-app-custom-code-div-11">
        <span style={{
          width: 34, height: 34, borderRadius: 9, background: snippet.accentColor + "22",
          border: `1.5px solid ${snippet.accentColor}44`,
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 16, color: snippet.accentColor, flexShrink: 0,
          fontWeight: 600,
        }} className="tr-app-routes-app-custom-code-span-12">
          {snippet.icon}
        </span>
        <div className="tr-app-routes-app-custom-code-div-13">
          <div style={{ fontSize: 16, fontWeight: 600, color: SHELL_C.text }} className="tr-app-routes-app-custom-code-div-14">{snippet.title}</div>
          <div style={{ fontSize: 14, color: SHELL_C.muted, marginTop: 2, lineHeight: 1.4 }} className="tr-app-routes-app-custom-code-div-15">{snippet.description}</div>
        </div>
      </div>

      {/* Live preview */}
      <div style={{ padding: "18px 20px", borderBottom: `1px solid ${SHELL_C.borderLight}`, background: "#fafbfc" }} className="tr-app-routes-app-custom-code-div-16">
        <div style={{ fontSize: 12, fontWeight: 600, color: SHELL_C.muted, textTransform: "uppercase", letterSpacing: ".06em", marginBottom: 10 }} className="tr-app-routes-app-custom-code-div-17">
          Live Preview — Sample Data
        </div>
        {snippet.preview}
      </div>

      {/* Code block */}
      <div style={{ padding: "16px 20px", borderBottom: `1px solid ${SHELL_C.borderLight}` }} className="tr-app-routes-app-custom-code-div-18">
        <div style={{ fontSize: 12, fontWeight: 600, color: SHELL_C.muted, textTransform: "uppercase", letterSpacing: ".06em", marginBottom: 8 }} className="tr-app-routes-app-custom-code-div-19">
          Snippet
        </div>
        <div style={{
          background: "#1e1e2e", borderRadius: 10,
          padding: "14px 16px",
          display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
        }} className="tr-app-routes-app-custom-code-div-20">
          <code style={{ fontSize: 14, color: "#a6e3a1", fontFamily: "monospace", wordBreak: "break-all", flex: 1 }} className="tr-app-routes-app-custom-code-code-21">
            {snippet.code}
          </code>
          <button
            onClick={copy}
            style={{
              border: "none", cursor: "pointer", borderRadius: 7,
              padding: "6px 12px", fontSize: 11.5, fontWeight: 600, flexShrink: 0,
              background: copied ? "#059669" : SHELL_C.accent,
              color: SHELL_C.onAccent, transition: "background .2s",
            }}
           className="tr-app-routes-app-custom-code-button-22">
            {copied ? "✓ Copied" : "Copy"}
          </button>
        </div>
      </div>

      {/* Prerequisite note */}
      <div style={{ padding: "12px 20px", background: SHELL_C.accentLt }} className="tr-app-routes-app-custom-code-div-23">
        <div style={{ fontSize: 14, color: SHELL_C.accentText, lineHeight: 1.5 }} className="tr-app-routes-app-custom-code-div-24">
          {snippet.prerequisite}
        </div>
      </div>
    </div>
  );
}

function CodeEditor({ label, value, onChange, placeholder, hint }) {
  return (
    <div className="tr-app-routes-app-custom-code-div-25">
      <div style={{ fontSize: 12.5, fontWeight: 600, color: SHELL_C.text, marginBottom: 6 }} className="tr-app-routes-app-custom-code-div-26">{label}</div>
      {hint && <div style={{ fontSize: 11.5, color: SHELL_C.muted, marginBottom: 8, lineHeight: 1.5 }} className="tr-app-routes-app-custom-code-div-27">{hint}</div>}
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        style={{
          width: "100%", boxSizing: "border-box",
          minHeight: 180, resize: "vertical",
          border: `1px solid ${SHELL_C.border}`, borderRadius: 10,
          padding: "12px 14px", fontSize: 12.5, fontFamily: "monospace",
          lineHeight: 1.6, background: "#1e1e2e",
          color: "#cdd6f4", outline: "none",
          transition: "border-color .15s",
        }}
        onFocus={(e) => (e.target.style.borderColor = SHELL_C.accent)}
        onBlur={(e) => (e.target.style.borderColor = SHELL_C.border)}
       className="tr-app-routes-app-custom-code-textarea-28"/>
    </div>
  );
}

// ─── Page ──────────────────────────────────────────────────────────────────────
export default function CustomCodePage() {
  const { shop, apiKey, lang: initialLang, customCss: initialCss, customJs: initialJs, isPro, badgeSettings, initialTab } = useLoaderData();

  const t = useAdminT();
  const [tab, setTab]         = useState(initialTab);
  const [lang, setLang]       = useState(initialLang);
  const [css, setCss]         = useState(initialCss);
  const [js, setJs]           = useState(initialJs);
  const [infoDismissed, setInfoDismissed]   = useState(false);
  const [errorDismissed, setErrorDismissed] = useState(false);

  const fetcher     = useFetcher();
  const langFetcher = useFetcher();

  // Success → short toast; errors are shown as a banner (see the alerts block).
  useEffect(() => {
    if (fetcher.data?.success === true) { notify("Saved"); setSavedCss(css); setSavedJs(js); }
    if (fetcher.data?.success === false) setErrorDismissed(false);
  }, [fetcher.data]);

  const changeLanguage = (key) => {
    setLang(key);
    langFetcher.submit(
      { actionType: "language", language: key },
      { method: "POST", encType: "application/json" },
    );
  };

  // Contextual Save Bar: the last-saved values are the baseline for "dirty".
  const [savedCss, setSavedCss] = useState(initialCss);
  const [savedJs, setSavedJs]   = useState(initialJs);
  const codeDirty  = isPro && (css !== savedCss || js !== savedJs);
  const codeSaving = fetcher.state !== "idle";

  const saveCode = () => {
    fetcher.submit(
      { actionType: "custom-code", css, js },
      { method: "POST", encType: "application/json" },
    );
  };
  const discardCode = () => { setCss(savedCss); setJs(savedJs); };

  return (
    // <div style={{ minHeight: "100vh", background: SHELL_C.bg, fontFamily: "var(--app-font-family)" }} className="tr-app-routes-app-custom-code-div-29">

    //   {/* ── Topbar ── */}
    //   <div style={{
    //     display: "flex", alignItems: "center", justifyContent: "space-between",
    //     padding: "0 24px", height: 56,
    //     background: SHELL_C.surface, borderBottom: `1px solid ${SHELL_C.border}`,
    //     position: "sticky", top: 0, zIndex: 100,
    //     boxShadow: "0 1px 4px rgba(0,0,0,.06)",
    //   }} className="tr-app-routes-app-custom-code-div-30">
    //     <div style={{ display: "flex", alignItems: "center", gap: 10 }} className="tr-app-routes-app-custom-code-div-31">
    //       <Link to="/app" style={{
    //         display: "flex", alignItems: "center", justifyContent: "center",
    //         width: 32, height: 32, borderRadius: 8, border: `1px solid ${SHELL_C.border}`,
    //         color: SHELL_C.text, textDecoration: "none", fontSize: 14, background: SHELL_C.bg,
    //       }}>←</Link>
    //       <div style={{ display: "flex", alignItems: "center", gap: 6 }} className="tr-app-routes-app-custom-code-div-32">
    //         <Link to="/app" style={{ fontSize: 13, color: SHELL_C.muted, textDecoration: "none" }}>Home</Link>
    //         <span style={{ fontSize: 13, color: SHELL_C.muted }} className="tr-app-routes-app-custom-code-span-33">/</span>
    //         <span style={{ fontSize: 13, fontWeight: 600, color: SHELL_C.text }} className="tr-app-routes-app-custom-code-span-34">{t.customCodeTitle}</span>
    //       </div>
    //     </div>

    //     {tab === "code" && (
    //       <div style={{ display: "flex", alignItems: "center", gap: 12 }} className="tr-app-routes-app-custom-code-div-35">
    //         {codeSaved && (
    //           <span style={{
    //             display: "inline-flex", alignItems: "center", gap: 5,
    //             fontSize: 12, fontWeight: 600, color: SHELL_C.green,
    //             background: SHELL_C.greenLt, padding: "4px 12px", borderRadius: 20,
    //           }} className="tr-app-routes-app-custom-code-span-36">
    //             ✓ Saved
    //           </span>
    //         )}
    //         <button
    //           onClick={saveCode}
    //           style={{
    //             border: "none", borderRadius: 8, padding: "8px 20px",
    //             background: SHELL_C.accent, color: "#fff",
    //             fontWeight: 600, fontSize: 13, cursor: "pointer",
    //           }}
    //          className="tr-app-routes-app-custom-code-button-37">
    //           {t.saveCode}
    //         </button>
    //       </div>
    //     )}
    //   </div>

    //   {/* ── Tab bar ── */}
    //   <TabBar active={tab} onChange={setTab} />

    //   {/* ── Content ── */}
    //   <div style={{ maxWidth: 860, margin: "0 auto", padding: "28px 24px" }} className="tr-app-routes-app-custom-code-div-38">

    //     {/* ── SNIPPETS TAB ── */}
    //     {tab === "snippets" && (
    //       <div className="tr-app-routes-app-custom-code-div-39">
    //         <div style={{ marginBottom: 24 }} className="tr-app-routes-app-custom-code-div-40">
    //           <h2 style={{ fontSize: 20, fontWeight: 600, color: SHELL_C.text, margin: "0 0 6px" }} className="tr-app-routes-app-custom-code-h2-41">
    //             Custom Shortcodes
    //           </h2>
    //           <p style={{ fontSize: 13, color: SHELL_C.muted, margin: 0, lineHeight: 1.6 }} className="tr-app-routes-app-custom-code-p-42">
    //             These snippets let you place review widgets anywhere in your theme Liquid files — not just in the Theme Editor block areas.
    //             Copy the snippet and paste it into any <code style={{ fontFamily: "monospace", background: SHELL_C.borderLight, padding: "1px 5px", borderRadius: 4 }} className="tr-app-routes-app-custom-code-code-43">.liquid</code> file.
    //           </p>
    //         </div>

    //         <div style={{ display: "flex", flexDirection: "column", gap: 20 }} className="tr-app-routes-app-custom-code-div-44">
    //           {SNIPPETS.map((s) => (
    //             <SnippetCard key={s.id} snippet={s} shop={shop} />
    //           ))}
    //         </div>

    //         {/* How it works */}
    //         <div style={{
    //           marginTop: 28, background: SHELL_C.surface, borderRadius: 14,
    //           border: `1px solid ${SHELL_C.border}`, padding: "18px 20px",
    //         }} className="tr-app-routes-app-custom-code-div-45">
    //           <div style={{ fontSize: 13, fontWeight: 600, color: SHELL_C.text, marginBottom: 12 }} className="tr-app-routes-app-custom-code-div-46">
    //             How shortcodes work
    //           </div>
    //           <div style={{ display: "flex", flexDirection: "column", gap: 10 }} className="tr-app-routes-app-custom-code-div-47">
    //             {[
    //               { step: "1", text: "Add the matching app block to your theme template in the Theme Editor (one block per template)." },
    //               { step: "2", text: "Paste the shortcode snippet in any Liquid file — product cards, section snippets, header/footer, anywhere." },
    //               { step: "3", text: "The block's script auto-detects all shortcode elements on the page and populates them with live data." },
    //             ].map((item) => (
    //               <div key={item.step} style={{ display: "flex", gap: 12, alignItems: "flex-start" }} className="tr-app-routes-app-custom-code-div-48">
    //                 <span style={{
    //                   width: 24, height: 24, borderRadius: "50%", background: SHELL_C.accent,
    //                   color: "#fff", display: "flex", alignItems: "center", justifyContent: "center",
    //                   fontSize: 11, fontWeight: 600, flexShrink: 0, marginTop: 1,
    //                 }} className="tr-app-routes-app-custom-code-span-49">
    //                   {item.step}
    //                 </span>
    //                 <span style={{ fontSize: 13, color: SHELL_C.muted, lineHeight: 1.6 }} className="tr-app-routes-app-custom-code-span-50">{item.text}</span>
    //               </div>
    //             ))}
    //           </div>
    //         </div>
    //       </div>
    //     )}

    //     {/* ── LANGUAGE TAB ── */}
    //     {tab === "language" && (
    //       <div className="tr-app-routes-app-custom-code-div-51">
    //         <div style={{ marginBottom: 24 }} className="tr-app-routes-app-custom-code-div-52">
    //           <h2 style={{ fontSize: 20, fontWeight: 600, color: SHELL_C.text, margin: "0 0 6px" }} className="tr-app-routes-app-custom-code-h2-53">
    //             {t.appLanguage}
    //           </h2>
    //           <p style={{ fontSize: 13, color: SHELL_C.muted, margin: 0, lineHeight: 1.6 }} className="tr-app-routes-app-custom-code-p-54">
    //             Controls the display language for the admin dashboard and all storefront widgets.
    //             Choose the language your customers speak.
    //           </p>
    //         </div>

    //         <div style={{
    //           background: SHELL_C.surface, borderRadius: 16, border: `1px solid ${SHELL_C.border}`,
    //           padding: 24, boxShadow: "0 1px 4px rgba(0,0,0,.05)",
    //         }} className="tr-app-routes-app-custom-code-div-55">
    //           <div style={{ fontSize: 12.5, fontWeight: 600, color: SHELL_C.text, marginBottom: 10 }} className="tr-app-routes-app-custom-code-div-56">
    //             Display language
    //           </div>
    //           <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 10 }} className="tr-app-routes-app-custom-code-div-57">
    //             {Object.entries(LANG_LABELS).map(([key, label]) => {
    //               const active = lang === key;
    //               return (
    //                 <button
    //                   key={key}
    //                   onClick={() => changeLanguage(key)}
    //                   style={{
    //                     padding: "10px 14px", borderRadius: 10, cursor: "pointer",
    //                     border: active ? `2px solid ${SHELL_C.accent}` : `1px solid ${SHELL_C.border}`,
    //                     background: active ? SHELL_C.accentLt : SHELL_C.bg,
    //                     color: active ? SHELL_C.accent : SHELL_C.text,
    //                     fontSize: 13, fontWeight: active ? 600 : 400,
    //                     textAlign: "left", transition: "all .15s",
    //                   }}
    //                  className="tr-app-routes-app-custom-code-button-58">
    //                   {label}
    //                   {active && <span style={{ float: "right", fontSize: 11 }} className="tr-app-routes-app-custom-code-span-59">✓</span>}
    //                 </button>
    //               );
    //             })}
    //           </div>

    //           {langFetcher.state !== "idle" && (
    //             <div style={{ marginTop: 14, fontSize: 12, color: SHELL_C.muted }} className="tr-app-routes-app-custom-code-div-60">Saving…</div>
    //           )}
    //           {langFetcher.state === "idle" && langFetcher.data?.success && (
    //             <div style={{ marginTop: 14, fontSize: 12, fontWeight: 600, color: SHELL_C.green }} className="tr-app-routes-app-custom-code-div-61">
    //               ✓ Language updated
    //             </div>
    //           )}

    //           <div style={{
    //             marginTop: 16, background: SHELL_C.accentLt, borderRadius: 10,
    //             padding: "10px 14px", fontSize: 11.5, color: SHELL_C.accent, lineHeight: 1.5,
    //           }} className="tr-app-routes-app-custom-code-div-62">
    //             Changes take effect immediately on the storefront — no need to republish your theme.
    //           </div>
    //         </div>
    //       </div>
    //     )}

    //     {/* ── CUSTOM CSS & JS TAB ── */}
    //     {tab === "code" && (
    //       isPro ? (
    //       <div className="tr-app-routes-app-custom-code-div-63">
    //         <div style={{ marginBottom: 24 }} className="tr-app-routes-app-custom-code-div-64">
    //           <h2 style={{ fontSize: 20, fontWeight: 600, color: SHELL_C.text, margin: "0 0 6px" }} className="tr-app-routes-app-custom-code-h2-65">
    //             {t.codeTab}
    //           </h2>
    //           <p style={{ fontSize: 13, color: SHELL_C.muted, margin: 0, lineHeight: 1.6 }} className="tr-app-routes-app-custom-code-p-66">
    //             Add custom styles or scripts that run on your storefront alongside the review widgets.
    //             Requires the <strong className="tr-app-routes-app-custom-code-strong-67">Custom Code Injector</strong> block added to your theme.
    //           </p>
    //         </div>

    //         {/* Setup note */}
    //         <div style={{
    //           background: "#fffbe6", borderRadius: 12, border: "1px solid #fde68a",
    //           padding: "14px 18px", marginBottom: 22,
    //         }} className="tr-app-routes-app-custom-code-div-68">
    //           <div style={{ fontSize: 12.5, fontWeight: 600, color: "#92400e", marginBottom: 4 }} className="tr-app-routes-app-custom-code-div-69">
    //             One-time setup required
    //           </div>
    //           <div style={{ fontSize: 12, color: "#78350f", lineHeight: 1.6 }} className="tr-app-routes-app-custom-code-div-70">
    //             Go to your Theme Editor → add the <strong className="tr-app-routes-app-custom-code-strong-71">"Trust Custom Code"</strong> block to your theme's header or footer section.
    //             This block loads your CSS and JS on every page. You only need to do this once.
    //           </div>
    //         </div>

    //         <div style={{ display: "flex", flexDirection: "column", gap: 20 }} className="tr-app-routes-app-custom-code-div-72">
    //           <div style={{
    //             background: SHELL_C.surface, borderRadius: 16, border: `1px solid ${SHELL_C.border}`,
    //             padding: 24, boxShadow: "0 1px 4px rgba(0,0,0,.05)",
    //           }} className="tr-app-routes-app-custom-code-div-73">
    //             <CodeEditor
    //               label={t.customCss}
    //               value={css}
    //               onChange={setCss}
    //               placeholder={`/* Example: change review card border radius */\n.review-card {\n  border-radius: 16px;\n}`}
    //               hint="Styles are injected via a <style> tag on every storefront page where the block is active."
    //             />
    //           </div>

    //           <div style={{
    //             background: SHELL_C.surface, borderRadius: 16, border: `1px solid ${SHELL_C.border}`,
    //             padding: 24, boxShadow: "0 1px 4px rgba(0,0,0,.05)",
    //           }} className="tr-app-routes-app-custom-code-div-74">
    //             <CodeEditor
    //               label={t.customJs}
    //               value={js}
    //               onChange={setJs}
    //               placeholder={`// Example: log when a review is submitted\ndocument.addEventListener('trust:review-submitted', function(e) {\n  console.log('Review submitted:', e.detail);\n});`}
    //               hint="Script is injected into the page head as a <script> tag. Runs after the page has loaded."
    //             />
    //           </div>
    //         </div>

    //         <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 20 }} className="tr-app-routes-app-custom-code-div-75">
    //           <button
    //             onClick={saveCode}
    //             style={{
    //               border: "none", borderRadius: 10, padding: "10px 28px",
    //               background: SHELL_C.accent, color: "#fff",
    //               fontWeight: 600, fontSize: 14, cursor: "pointer",
    //               boxShadow: `0 2px 8px ${SHELL_C.accent}44`,
    //             }}
    //            className="tr-app-routes-app-custom-code-button-76">
    //             {t.saveCode}
    //           </button>
    //         </div>
    //       </div>
    //       ) : (
    //         <AdvancedPaywall
    //           title="Custom CSS/JS — Advanced Plan"
    //           description="Add custom styles or scripts that run on your storefront alongside the review widgets."
    //           features={[
    //             "Inject custom CSS",
    //             "Inject custom JS",
    //             "PageFly & GemPages support",
    //             "Everything else in Advanced",
    //           ]}
    //           accentColor={SHELL_C.accent}
    //         />
    //       )
    //     )}
    //   </div>
    // </div>
    <div
  style={{
    minHeight: "100vh",
    background: "#F1F1F1",
    fontFamily: "var(--app-font-family)",
    maxWidth: "100%",
    overflowX: "clip",
  }}
  className="tr-app-routes-app-custom-code-div-29"
>
  <style>{`
    .tr-app-routes-app-custom-code-div-29 pre,
    .tr-app-routes-app-custom-code-div-29 textarea,
    .tr-app-routes-app-custom-code-div-29 code { max-width: 100%; box-sizing: border-box; }
    @media (max-width: 640px) {
      .tr-app-routes-app-custom-code-div-38 { padding: 16px 12px 28px !important; }
      .tr-app-routes-app-custom-code-div-7 {
        display: grid !important; grid-template-columns: 1fr 1fr 40px; gap: 6px !important; padding: 10px 12px !important;
      }
      .tr-tab-off { display: none !important; }
      .tr-tab-more { display: block !important; }
      .tr-app-routes-app-custom-code-div-7 > button {
        flex-shrink: 1 !important; min-width: 0; white-space: normal !important; text-align: center;
        justify-content: center; padding: 9px 6px !important; font-size: 13px !important;
        border-radius: 9px !important; background-clip: padding-box;
      }
      .tr-app-routes-app-custom-code-span-9 { display: none !important; }
    }
  `}</style>
  {/* ── Topbar ── */}
  <div
    style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      padding: "0 24px",
      height: 62,
      background: "linear-gradient(135deg,#FFFFFF 0%,#EAF3FE 100%)",
      borderBottom: "1px solid #D5E6FB",
      position: "sticky",
      top: 0,
      zIndex: 100,
      boxShadow: "0 6px 18px rgba(16,34,74,.06)",
    }}
    className="tr-app-routes-app-custom-code-div-30"
  >
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
      }}
      className="tr-app-routes-app-custom-code-div-31"
    >
      <Link
        to="/app"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: 34,
          height: 34,
          borderRadius: 9,
          border: "1px solid #D5E6FB",
          color: "#10224A",
          textDecoration: "none",
          fontSize: 15,
          background: "#FFFFFF",
          boxShadow: "0 4px 10px rgba(16,34,74,.05)",
        }}
      >
        ←
      </Link>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "5px 9px",
          background: "#FFFFFF",
          border: "1px solid #D5E6FB",
          borderRadius: 8,
        }}
        className="tr-app-routes-app-custom-code-div-32"
      >
        <Link
          to="/app"
          style={{
            fontSize: 14,
            color: "#5C5F62",
            textDecoration: "none",
          }}
        >
          Home
        </Link>

        <span
          style={{
            fontSize: 14,
            color: "#5C5F62",
          }}
          className="tr-app-routes-app-custom-code-span-33"
        >
          /
        </span>

        <span
          style={{
            fontSize: 16,
            fontWeight: 700,
            color: "#10224A",
          }}
          className="tr-app-routes-app-custom-code-span-34"
        >
          {t.customCodeTitle}
        </span>
      </div>
    </div>

  </div>

  {/* ── Tab bar ── */}
  <TabBar active={tab} onChange={setTab} />

  {/* ── Content ── */}
  <div
    style={{
      maxWidth: tab === "settings" ? 1280 : 920,
      margin: "0 auto",
      padding: "26px 24px 34px",
    }}
    className="tr-app-routes-app-custom-code-div-38"
  >
    <SaveBar id="custom-code-save-bar" dirty={codeDirty} saving={codeSaving} onSave={saveCode} onDiscard={discardCode} saveLabel={t.saveCode} discardLabel="Discard" />

    {/* ── Alerts (Shopify alert guidelines: banners for info / warning / error) ── */}
    <div style={{ display: "grid", gap: 12, marginBottom: 16 }}>
      {fetcher.data?.success === false && !errorDismissed && (
        <AlertBanner tone="critical" title="Couldn't save your changes" onDismiss={() => setErrorDismissed(true)}>
          <p style={{ margin: 0 }}>{fetcher.data.message || "Something went wrong. Please try again."}</p>
        </AlertBanner>
      )}
      {tab === "code" && !isPro && (
        <AlertBanner tone="warning" title="Custom CSS & JS needs the Advanced plan">
          <p style={{ margin: 0 }}>Upgrade your plan to save custom code. Your existing code stays as it is.</p>
        </AlertBanner>
      )}
      {tab === "snippets" && !infoDismissed && (
        <AlertBanner tone="info" title="Add the block first" onDismiss={() => setInfoDismissed(true)}>
          <p style={{ margin: 0 }}>Snippets only render once the matching block is added in the Theme Editor.</p>
        </AlertBanner>
      )}
    </div>

    {tab === "snippets" && <EngineScriptCard shop={shop} apiKey={apiKey} />}

    {/* ── SNIPPETS TAB ── */}
    {tab === "snippets" && (
      <div className="tr-app-routes-app-custom-code-div-39">
        <div
          style={{
            marginBottom: 18,
            padding: "18px 20px",
            background: "linear-gradient(135deg,#FFFFFF,#EAF3FE)",
            border: "1px solid #D5E6FB",
            borderRadius: 14,
            boxShadow: "0 7px 20px rgba(16,34,74,.05)",
          }}
          className="tr-app-routes-app-custom-code-div-40"
        >
          <h2
            style={{
              fontSize: 22,
              fontWeight: 750,
              color: "#10224A",
              margin: "0 0 6px",
              letterSpacing: "-.02em",
            }}
            className="tr-app-routes-app-custom-code-h2-41"
          >
            Custom Shortcodes
          </h2>

          <p
            style={{
              fontSize: 14,
              color: "#5C5F62",
              margin: 0,
              lineHeight: 1.65,
            }}
            className="tr-app-routes-app-custom-code-p-42"
          >
            These snippets let you place review widgets anywhere in your theme Liquid files — not just in the Theme Editor block areas.
            Copy the snippet and paste it into any{" "}
            <code
              style={{
                fontFamily: "monospace",
                background: "#D5E6FB",
                color: "#10224A",
                padding: "2px 6px",
                borderRadius: 5,
                fontSize: 14,
              }}
              className="tr-app-routes-app-custom-code-code-43"
            >
              .liquid
            </code>{" "}
            file.
          </p>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
          className="tr-app-routes-app-custom-code-div-44"
        >
          {SNIPPETS.map((s) => (
            <SnippetCard key={s.id} snippet={s} shop={shop} />
          ))}
        </div>

        <ManualInstallGuide />

        {/* How it works */}
        <div
          style={{
            marginTop: 20,
            background: "#FFFFFF",
            borderRadius: 14,
            border: "1px solid #D5E6FB",
            padding: "16px 18px",
            boxShadow: "0 7px 20px rgba(16,34,74,.05)",
          }}
          className="tr-app-routes-app-custom-code-div-45"
        >
          <div
            style={{
              fontSize: 16,
              fontWeight: 700,
              color: "#10224A",
              marginBottom: 10,
            }}
            className="tr-app-routes-app-custom-code-div-46"
          >
            How shortcodes work
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
            className="tr-app-routes-app-custom-code-div-47"
          >
            {[
              {
                step: "1",
                text: "Add the matching app block to your theme template in the Theme Editor (one block per template).",
              },
              {
                step: "2",
                text: "Paste the shortcode snippet in any Liquid file — product cards, section snippets, header/footer, anywhere.",
              },
              {
                step: "3",
                text: "The block's script auto-detects all shortcode elements on the page and populates them with live data.",
              },
            ].map((item) => (
              <div
                key={item.step}
                style={{
                  display: "flex",
                  gap: 10,
                  alignItems: "flex-start",
                  padding: "8px 10px",
                  background: "#F8FBFF",
                  border: "1px solid #E1ECF4",
                  borderRadius: 9,
                }}
                className="tr-app-routes-app-custom-code-div-48"
              >
                <span
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: "50%",
                    background: "#303030",
                    color: "#FFFFFF",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 11,
                    fontWeight: 700,
                    flexShrink: 0,
                  }}
                  className="tr-app-routes-app-custom-code-span-49"
                >
                  {item.step}
                </span>

                <span
                  style={{
                    fontSize: 14,
                    color: "#5C5F62",
                    lineHeight: 1.6,
                  }}
                  className="tr-app-routes-app-custom-code-span-50"
                >
                  {item.text}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    )}

    {/* ── LANGUAGE TAB ── */}
    {tab === "language" && (
      <div className="tr-app-routes-app-custom-code-div-51">
        <div
          style={{
            marginBottom: 16,
            padding: "18px 20px",
            background: "linear-gradient(135deg,#FFFFFF,#EAF3FE)",
            border: "1px solid #D5E6FB",
            borderRadius: 14,
            boxShadow: "0 7px 20px rgba(16,34,74,.05)",
          }}
          className="tr-app-routes-app-custom-code-div-52"
        >
          <h2
            style={{
              fontSize: 22,
              fontWeight: 750,
              color: "#10224A",
              margin: "0 0 6px",
              letterSpacing: "-.02em",
            }}
            className="tr-app-routes-app-custom-code-h2-53"
          >
            {t.appLanguage}
          </h2>

          <p
            style={{
              fontSize: 13,
              color: "#5C5F62",
              margin: 0,
              lineHeight: 1.65,
            }}
            className="tr-app-routes-app-custom-code-p-54"
          >
            Controls the display language for the admin dashboard and all storefront widgets.
            Choose the language your customers speak.
          </p>
        </div>

        <div
          style={{
            background: "#FFFFFF",
            borderRadius: 16,
            border: "1px solid #D5E6FB",
            padding: 20,
            boxShadow: "0 8px 24px rgba(16,34,74,.06)",
          }}
          className="tr-app-routes-app-custom-code-div-55"
        >
          <div
            style={{
              fontSize: 16,
              fontWeight: 700,
              color: "#10224A",
              marginBottom: 9,
            }}
            className="tr-app-routes-app-custom-code-div-56"
          >
            Display language
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
              gap: 8,
            }}
            className="tr-app-routes-app-custom-code-div-57"
          >
            {Object.entries(LANG_LABELS).map(([key, label]) => {
              const active = lang === key;

              return (
                <button
                  key={key}
                  onClick={() => changeLanguage(key)}
                  style={{
                    padding: "10px 13px",
                    borderRadius: 9,
                    cursor: "pointer",
                    border: active
                      ? "2px solid #2A74C9"
                      : "1px solid #D5E6FB",
                    background: active ? "#EAF3FE" : "#FFFFFF",
                    color: active ? "#10224A" : "#5C5F62",
                    fontSize: 14,
                    fontWeight: active ? 700 : 500,
                    textAlign: "left",
                    transition: "all .15s",
                    boxShadow: active
                      ? "0 5px 14px rgba(42,116,201,.10)"
                      : "none",
                  }}
                  className="tr-app-routes-app-custom-code-button-58"
                >
                  {label}

                  {active && (
                    <span
                      style={{
                        float: "right",
                        fontSize: 14,
                        color: "#2A74C9",
                      }}
                      className="tr-app-routes-app-custom-code-span-59"
                    >
                      ✓
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {langFetcher.state !== "idle" && (
            <div
              style={{
                marginTop: 12,
                fontSize: 12,
                color: "#5C5F62",
              }}
              className="tr-app-routes-app-custom-code-div-60"
            >
              Saving…
            </div>
          )}

          {langFetcher.state === "idle" && langFetcher.data?.success && (
            <div
              style={{
                marginTop: 12,
                fontSize: 12,
                fontWeight: 700,
                color: SHELL_C.green,
              }}
              className="tr-app-routes-app-custom-code-div-61"
            >
              ✓ Language updated
            </div>
          )}

          <div
            style={{
              marginTop: 14,
              background: "#EAF3FE",
              border: "1px solid #D5E6FB",
              borderRadius: 9,
              padding: "10px 12px",
              fontSize: 14,
              color: "#5C5F62",
              lineHeight: 1.55,
            }}
            className="tr-app-routes-app-custom-code-div-62"
          >
            Changes take effect immediately on the storefront — no need to republish your theme.
          </div>
        </div>
      </div>
    )}

    {/* ── SETTINGS TAB (Star Rating Badge) ── */}
    {tab === "settings" && <StarBadgeSettings settings={badgeSettings} />}

    {/* ── CUSTOM CSS & JS TAB ── */}
    {tab === "code" &&
      (isPro ? (
        <div className="tr-app-routes-app-custom-code-div-63">
          <div
            style={{
              marginBottom: 16,
              padding: "18px 20px",
              background: "linear-gradient(135deg,#FFFFFF,#EAF3FE)",
              border: "1px solid #D5E6FB",
              borderRadius: 14,
              boxShadow: "0 7px 20px rgba(16,34,74,.05)",
            }}
            className="tr-app-routes-app-custom-code-div-64"
          >
            <h2
              style={{
                fontSize: 22,
                fontWeight: 750,
                color: "#10224A",
                margin: "0 0 6px",
                letterSpacing: "-.02em",
              }}
              className="tr-app-routes-app-custom-code-h2-65"
            >
              {t.codeTab}
            </h2>

            <p
              style={{
                fontSize: 13,
                color: "#5C5F62",
                margin: 0,
                lineHeight: 1.65,
              }}
              className="tr-app-routes-app-custom-code-p-66"
            >
              Add custom styles or  that run on every page of your storefront alongside the review widgets.
            </p>
          </div>

          {/* Setup note */}
          <div
            style={{
              background: "#FFF9E8",
              borderRadius: 11,
              border: "1px solid #F2D58A",
              padding: "12px 15px",
              marginBottom: 16,
            }}
            className="tr-app-routes-app-custom-code-div-68"
          >
            <div
              style={{
                fontSize: 12.5,
                fontWeight: 700,
                color: "#8A5A12",
                marginBottom: 3,
              }}
              className="tr-app-routes-app-custom-code-div-69"
            >
              One-time setup required
            </div>

            <div
              style={{
                fontSize: 12,
                color: "#8A651F",
                lineHeight: 1.6,
              }}
              className="tr-app-routes-app-custom-code-div-70"
            >
              On the Home page click{" "}
              <strong className="tr-app-routes-app-custom-code-strong-71">
                Install Widget
              </strong>{" "}
              → <strong>Continue to Theme Editor</strong> → <strong>Save</strong>. That turns on the
              Trust Reviews app embed, which loads your CSS and JS on every page. You only need to do this once.
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 14,
            }}
            className="tr-app-routes-app-custom-code-div-72"
          >
            <div
              style={{
                background: "#FFFFFF",
                borderRadius: 14,
                border: "1px solid #D5E6FB",
                padding: 20,
                boxShadow: "0 7px 20px rgba(16,34,74,.05)",
              }}
              className="tr-app-routes-app-custom-code-div-73"
            >
              <CodeEditor
                label={t.customCss}
                value={css}
                onChange={setCss}
                placeholder={`/* Example: change review card border radius */
.review-card {
  border-radius: 16px;
}`}
                hint="Styles are injected via a <style> tag on every storefront page once the Trust Reviews app embed is on."
              />
            </div>

            <div
              style={{
                background: "#FFFFFF",
                borderRadius: 14,
                border: "1px solid #D5E6FB",
                padding: 20,
                boxShadow: "0 7px 20px rgba(16,34,74,.05)",
              }}
              className="tr-app-routes-app-custom-code-div-74"
            >
              <CodeEditor
                label={t.customJs}
                value={js}
                onChange={setJs}
                placeholder={`// Example: log when a review is submitted
document.addEventListener('trust:review-submitted', function(e) {
  console.log('Review submitted:', e.detail);
});`}
                hint="Script is injected into the page head as a <script> tag. Runs after the page has loaded."
              />
            </div>
          </div>

        </div>
      ) : (
        <AdvancedPaywall
          title="Custom CSS/JS — Advanced Plan"
          description="Add custom styles or scripts that run on your storefront alongside the review widgets."
          features={[
            "Inject custom CSS",
            "Inject custom JS",
            "PageFly & GemPages support",
            "Everything else in Advanced",
          ]}
          accentColor={SHELL_C.accent}
        />
      ))}
  </div>
</div>
  );
}
