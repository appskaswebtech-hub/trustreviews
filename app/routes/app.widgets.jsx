import { useEffect, useMemo, useState } from "react";
import { Link, useFetcher, useLoaderData, useNavigate, useRevalidator } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { useAdminT } from "../utils/adminTranslations";
import { PSearchField } from "../components/PolarisFields";
import { WIDGETS as ALL_WIDGETS, PURPOSES, editorTemplateForWidget, editorTargetFor, isAdvancedWidget } from "../utils/widgetCatalog";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import { guideFor } from "../utils/widgetGuides";
import { getThemeAppBlocks, showcaseAssignments, installedWidgetKeys } from "../utils/themeInstalls.server";
import { APP_SETTINGS, isSettingOn } from "../utils/appSettings.server";
import InstallVideo from "./how-to-install-widgets/InstallVideo";
import { WIDGETS as VIDEO_WIDGETS } from "./how-to-install-widgets/guideData";
import { BRAND } from "../utils/brand";
import { useActionFeedback } from "../utils/useActionFeedback";
import { SettingsPage } from "../components/SettingsParts";

const SOCIAL_WIDGET_KEYS = ["instagram_shopping", "instagram_feed", "instagram_stories"];

export async function loader({ request }) {
  const { admin, session } = await authenticate.admin(request);

  const socialOn = await isSettingOn(APP_SETTINGS.socialWidgets);
  const [storeRow, installs, themeBlocks, isPro] = await Promise.all([
    db.store.findUnique({ where: { shop: session.shop }, select: { widgetsEnabled: true } }).catch(() => null),
    db.widgetInstall.findMany({
      where: { shop: session.shop },
      select: { widgetKey: true },
      orderBy: { installedAt: "desc" },
    }),
    getThemeAppBlocks(admin, ALL_WIDGETS.flatMap((w) => [w.blockHandle, w.embedHandle]).filter(Boolean)),
    hasAdvancedAccess(session.shop).catch(() => false),
  ]);
  const clickedKeys = installs.map((i) => i.widgetKey);
  const assignments = themeBlocks ? await showcaseAssignments(db, session.shop, themeBlocks) : {};

  return {
    shop: session.shop,
    apiKey: process.env.SHOPIFY_API_KEY || "",
    widgetsEnabled: storeRow ? storeRow.widgetsEnabled !== false : true,
    // Advanced access (paid plan or grandfathered legacyAccess). Without it the
    // Advanced-only widgets are shown locked, with an upgrade button.
    isPro,
    // Instagram / Facebook widgets are hidden unless AppSetting "widgets.instagram_facebook" is on.
    hiddenKeys: socialOn ? [] : SOCIAL_WIDGET_KEYS,
    installedKeys: themeBlocks ? [...installedWidgetKeys(ALL_WIDGETS, themeBlocks, clickedKeys, assignments)] : clickedKeys,
  };
}


export async function action({ request }) {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();

  // Master switch: hides / shows every Trust Reviews block on the storefront.
  if (form.get("intent") === "toggleWidgets") {
    const enabled = form.get("enabled") === "true";
    try {
      await db.store.updateMany({ where: { shop: session.shop }, data: { widgetsEnabled: enabled } });
    } catch (err) {
      console.error("[widgets] toggleWidgets failed:", err.message);
      return { ok: false, message: "Couldn't update the widgets switch. Please try again." };
    }
    return {
      ok: true,
      widgetsEnabled: enabled,
      message: enabled ? "Widgets are showing on your store" : "Widgets are hidden on your store",
    };
  }

  const widgetKey = form.get("widgetKey");

  // Advanced-only widgets can't be added without the Advanced plan.
  const target = ALL_WIDGETS.find((w) => w.key === widgetKey);
  if (target && isAdvancedWidget(target) && !(await hasAdvancedAccess(session.shop))) {
    return { ok: false, message: "This widget needs the Advanced plan." };
  }

  // installedAt is refreshed on every click: the next new "Trust Reviews" block
  // rendered in the Theme Editor (Saved widget = Auto) picks this widget up.
  await db.widgetInstall.upsert({
    where: { shop_widgetKey: { shop: session.shop, widgetKey } },
    update: { installedAt: new Date() },
    create: { shop: session.shop, widgetKey },
  });

  return { ok: true };
}

/* ─────────────────────────────────────────
   TOKENS
───────────────────────────────────────── */
const C = {
  bg: "#F1F1F1", surface: "#ffffff", border: "#e3e3e3",
  text: BRAND.navy, body: "#344054", muted: "#5C5F62",
  accent: BRAND.blue, accentDk: BRAND.navy, accentLt: BRAND.blueLight,
  green: "#0B5448", greenLt: "#E6F4F1",
  amber: "#8A5A00", amberLt: "#FEF3DC",
  onAccent: BRAND.onBlue, accentText: BRAND.blueText,
};

const btn = {
  minHeight: 44, padding: "0 20px", borderRadius: 10, fontSize: 14, fontWeight: 600,
  fontFamily: "inherit", cursor: "pointer", display: "inline-flex", alignItems: "center",
  justifyContent: "center", textDecoration: "none", whiteSpace: "nowrap", boxSizing: "border-box",
};
const btnPrimary   = { ...btn, border: "none", background: C.accent, color: C.onAccent };
const btnSecondary = { ...btn, border: "1px solid #8A8A8A", background: "#fff", color: C.text };

function installUrlFor(widget, shop, apiKey) {
  // App embed: opens Theme Editor → App embeds with it switched on.
  if (widget.embedHandle) {
    return `https://${shop}/admin/themes/current/editor` +
      `?context=apps&activateAppId=${encodeURIComponent(apiKey)}/${encodeURIComponent(widget.embedHandle)}`;
  }
  if (!widget.blockHandle) return null;
  return `https://${shop}/admin/themes/current/editor` +
    `?template=${editorTemplateForWidget(widget)}&addAppBlockId=${encodeURIComponent(apiKey)}/${encodeURIComponent(widget.blockHandle)}` +
    `&target=${editorTargetFor(widget.blockHandle)}`;
}

// Upgrade buttons in the widget guide for Advanced-only widgets.
function UpgradeAction() {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "flex-end" }}>
      <button type="button" disabled aria-disabled="true" title="Available on the Advanced plan"
        onClick={(e) => e.stopPropagation()}
        style={{ ...btnSecondary, cursor: "not-allowed", color: C.muted, borderColor: C.border, background: C.bg }}>
        🔒 Install
      </button>
      <Link to="/app/billing" onClick={(e) => e.stopPropagation()} style={btnPrimary}>
        Upgrade to Advanced →
      </Link>
    </div>
  );
}

/* ─────────────────────────────────────────
   WIDGET CARD (Polaris, widgets page design December 2026)
───────────────────────────────────────── */
function WidgetCard({ widget, installed, locked, shop, apiKey, onInstallClick, onGuideClick }) {
  const navigate = useNavigate();
  const installUrl = installUrlFor(widget, shop, apiKey);
  // An app embed has no settings page in the app: its settings live in the
  // Theme Editor, so "Customize" opens the editor there.
  const isEmbed = Boolean(widget.embedHandle);

  const customize = isEmbed
    ? <s-button variant={installed ? "secondary" : "tertiary"} href={installUrl} target="_blank">Customize</s-button>
    : <s-button variant={installed ? "secondary" : "tertiary"} onClick={() => navigate(widget.href)}>{installUrl ? "Customize" : "Learn more"}</s-button>;

  return (
    <s-section accessibilityLabel={widget.title}>
      <s-stack gap="base">
        <s-clickable borderRadius="base" accessibilityLabel={`How ${widget.title} works`} onClick={() => onGuideClick(widget)}>
          <s-box background="subdued" borderRadius="base" overflow="hidden">
            {widget.image ? (
              <s-image src={widget.image} alt="" aspectRatio="2/1" objectFit="cover" loading="lazy" />
            ) : (
              <div style={{ aspectRatio: "2 / 1", background: widget.bg }} />
            )}
          </s-box>
        </s-clickable>
        <s-stack gap="small-400">
          <s-grid gridTemplateColumns="1fr auto" gap="small-200" alignItems="center">
            <s-heading>{widget.title}</s-heading>
            {installed ? <s-badge tone="success">Live</s-badge> : (locked || isAdvancedWidget(widget)) ? <s-badge>Advanced</s-badge> : null}
          </s-grid>
          <s-text color="subdued">{widget.description}</s-text>
        </s-stack>
        <s-stack direction="inline" gap="small-200" alignItems="center">
          {locked ? (
            <s-button variant="primary" onClick={() => navigate("/app/billing")}>Upgrade to Advanced</s-button>
          ) : (
            <>
              {!installed && installUrl && (
                <s-button href={installUrl} target="_blank" onClick={() => onInstallClick(widget.key)}>Add to store</s-button>
              )}
              {customize}
            </>
          )}
          <s-button variant="tertiary" icon="info" accessibilityLabel={`How ${widget.title} works`} onClick={() => onGuideClick(widget)} />
        </s-stack>
      </s-stack>
    </s-section>
  );
}

// "Shows reviews + Write a review" / "Shows reviews only" / … — tells the
// merchant at a glance which widget lets customers leave a review.
// (Used inside the ⓘ guide; the cards stay clean and the filter chips do this job.)
function PurposeTag({ purpose }) {
  const p = PURPOSES[purpose];
  return (
    <span style={{
      alignSelf: "flex-start", display: "inline-flex", alignItems: "center",
      fontSize: 12, fontWeight: 650, color: p.color, background: p.bg,
      borderRadius: 20, padding: "3px 10px",
    }}>
      {p.label}
    </span>
  );
}

// ⓘ guide: what the widget does, where it shows, how to install it — with the
// same 20-second Theme Editor walkthrough as the public install guide.
function WidgetGuideModal({ widget, shop, apiKey, installed, locked, onInstallClick, onClose }) {
  const navigate = useNavigate();
  const t = useAdminT();
  const guide = guideFor(widget);
  const video = VIDEO_WIDGETS.find((w) => w.key === widget.key && w.hasVideo);
  const installUrl = installUrlFor(widget, shop, apiKey);

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const label = { fontSize: 12, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: ".05em", margin: "18px 0 6px" };

  return (
    <div
      role="presentation"
      onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(23,32,42,.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="widget-guide-title"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%", maxWidth: 720, maxHeight: "92vh", overflowY: "auto", background: C.surface,
          borderRadius: 16, border: `1px solid ${C.border}`, boxShadow: "0 24px 60px rgba(23,32,42,.25)",
          padding: "20px 22px", fontFamily: "var(--app-font-family)",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
          <div>
            <h2 id="widget-guide-title" style={{ margin: 0, fontSize: 20, fontWeight: 700, color: C.text }}>{widget.title}</h2>
            {PURPOSES[widget.purpose] && <div style={{ marginTop: 8, display: "flex" }}><PurposeTag purpose={widget.purpose} /></div>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{ border: "1px solid #8A8A8A", background: C.bg, color: C.text, borderRadius: 8, width: 32, height: 32, fontSize: 15, cursor: "pointer", flexShrink: 0 }}
          >
            ✕
          </button>
        </div>

        <div style={label}>What it does</div>
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: C.text }}>{widget.description}</p>

        <div style={label}>Where it shows on your store</div>
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: C.text }}>{guide.where}</p>

        <div style={label}>How to use it</div>
        <ol style={{ margin: 0, paddingLeft: 20, fontSize: 14, lineHeight: 1.7, color: C.text }}>
          {guide.steps.map((s) => <li key={s}>{s}</li>)}
        </ol>

        {guide.tip && (
          <div style={{ marginTop: 14, padding: "10px 12px", borderRadius: 10, background: "#FFF9E8", border: "1px solid #F2D58A", fontSize: 13, lineHeight: 1.55, color: "#7A5212" }}>
            💡 {guide.tip}
          </div>
        )}

        {video && (
          <>
            <div style={label}>Watch: installing it in the Theme Editor</div>
            <InstallVideo widget={video} />
          </>
        )}

        {locked ? (
          <div style={{ marginTop: 18, padding: "12px 14px", borderRadius: 10, background: "#FFF9ED", border: "1px solid #ECD8A4", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <span style={{ fontSize: 14, color: "#7A5212" }}>🔒 This widget is part of the Advanced plan. Upgrade to add it to your store.</span>
            <UpgradeAction />
          </div>
        ) : (
        <div style={{ display: "flex", justifyContent: "flex-end", flexWrap: "wrap", gap: 8, marginTop: 18 }}>
          {widget.embedHandle ? (
            <a href={installUrl} target="_blank" rel="noreferrer" style={btnSecondary}>
              Customize ↗
            </a>
          ) : (
            <button type="button" onClick={() => navigate(widget.href)} style={btnSecondary}>
              {installUrl ? "Configure →" : "Learn more →"}
            </button>
          )}
          {installUrl && !installed && (
            <a
              href={installUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => onInstallClick(widget.key)}
              style={btnPrimary}
            >
              {t.install} ↗
            </a>
          )}
        </div>
        )}
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────
   PAGE
───────────────────────────────────────── */
// Where each widget goes, for the page filter. Anything not listed is a
// product page widget.
const HOME_PAGE = new Set(["homepage_reviews", "instagram_shopping", "instagram_feed", "instagram_stories"]);
const WHOLE_STORE = new Set([
  "review_wall", "happy_page", "collection_ratings", "popup_reviews", "floating_reviews_tab",
  "all_reviews_counter", "google_reviews", "customer_accounts",
]);
const placeOf = (w) => (HOME_PAGE.has(w.key) ? "home" : WHOLE_STORE.has(w.key) ? "store" : "product");

// Shows the first 9 until the merchant searches, filters or taps "Show all".
const PAGE_SIZE = 9;

const PLACES = [
  { id: "all", label: "All" },
  { id: "product", label: "Product page" },
  { id: "home", label: "Home page" },
  { id: "store", label: "Whole store" },
  { id: "live", label: "Live now" },
];

export default function WidgetsGalleryPage() {
  const { shop, apiKey, installedKeys, widgetsEnabled, hiddenKeys, isPro } = useLoaderData();
  // Shadows the module-level catalogue: the page only lists widgets that are switched on.
  const WIDGETS = useMemo(() => ALL_WIDGETS.filter((w) => !hiddenKeys.includes(w.key)), [hiddenKeys]);
  const t = useAdminT();
  const switchFetcher = useFetcher();
  const switchPending = switchFetcher.state !== "idle";
  useActionFeedback(switchFetcher.data);
  const widgetsOn = switchPending
    ? switchFetcher.formData?.get("enabled") === "true"
    : (switchFetcher.data?.widgetsEnabled ?? widgetsEnabled);
  const setWidgetsOn = (enabled) => {
    switchFetcher.submit({ intent: "toggleWidgets", enabled: String(enabled) }, { method: "post" });
  };
  const [installed, setInstalled] = useState(new Set(installedKeys));
  const revalidator = useRevalidator();

  // The loader reads the live theme, so take its answer whenever it reloads…
  useEffect(() => { setInstalled(new Set(installedKeys)); }, [installedKeys]);

  // …and reload when the merchant comes back from the Theme Editor tab, so a
  // block they added or removed there shows up here without a manual refresh.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && revalidator.state === "idle") revalidator.revalidate();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [revalidator]);
  const [search, setSearch] = useState("");
  const [place, setPlace] = useState("all");
  const [showAll, setShowAll] = useState(false);
  const [guideWidget, setGuideWidget] = useState(null);

  // Locked = Advanced-only widget on a store without Advanced access. A widget the
  // store has already added to its theme is never locked here, so existing stores
  // see no change (the storefront applies its own plan check).
  const isLocked = (w) => !isPro && isAdvancedWidget(w) && !installed.has(w.key);

  const markInstalled = (key) => {
    setInstalled((prev) => new Set(prev).add(key));
    const fd = new FormData();
    fd.set("widgetKey", key);
    fetch("/app/widgets", { method: "POST", body: fd }).catch(() => {});
  };

  const q = search.trim().toLowerCase();
  const shown = WIDGETS
    .filter((w) => place === "all" || (place === "live" ? installed.has(w.key) : placeOf(w) === place))
    .filter((w) => !q || `${w.title} ${w.description}`.toLowerCase().includes(q));
  const isFiltering = Boolean(q) || place !== "all";
  const visible = showAll || isFiltering ? shown : shown.slice(0, PAGE_SIZE);
  const hasMore = visible.length < shown.length;

  return (
    // The old Widgets page (with the widget pictures), shown as the first page
    // inside Settings; the Settings layout owns the <s-page>.
    <SettingsPage title={t.widgetsTitle || "Widgets"}>
      <s-stack gap="base">
        {/* Master switch */}
        <s-banner tone={widgetsOn ? "info" : "warning"} heading={widgetsOn ? "Widgets are showing on your storefront" : "Widgets are hidden on your storefront"}>
          <s-stack gap="small-200">
            <s-text>
              {widgetsOn
                ? "Turn this off to hide every Trust Reviews widget from your store without removing them from your theme."
                : "Customers can't see any Trust Reviews widget right now. Turn them back on whenever you're ready."}
            </s-text>
            <s-stack direction="inline">
              <s-button variant={widgetsOn ? undefined : "primary"} loading={switchPending ? "" : undefined} onClick={() => setWidgetsOn(!widgetsOn)}>
                {widgetsOn ? "Turn off widgets" : "Turn on widgets"}
              </s-button>
            </s-stack>
          </s-stack>
        </s-banner>

        <s-stack direction="inline" gap="small-300" alignItems="center">
          {PLACES.map((p) => (
            <s-button key={p.id} variant={place === p.id ? "secondary" : "tertiary"} onClick={() => { setPlace(p.id); setShowAll(false); }}>{p.label}</s-button>
          ))}
          <div style={{ flex: "1 1 220px", maxWidth: 320 }}>
            <PSearchField label={t.searchWidgets} placeholder={t.searchWidgets} value={search} onInput={(v) => { setSearch(v); setShowAll(false); }} />
          </div>
        </s-stack>

        {shown.length === 0 && (
          <s-section><s-text color="subdued">No widgets match. Try another name.</s-text></s-section>
        )}

        <s-grid gridTemplateColumns="repeat(auto-fill, minmax(270px, 1fr))" gap="base">
          {visible.map((w) => (
            <WidgetCard
              key={w.key}
              widget={w}
              installed={installed.has(w.key)}
              locked={isLocked(w)}
              shop={shop}
              apiKey={apiKey}
              onInstallClick={markInstalled}
              onGuideClick={setGuideWidget}
            />
          ))}
        </s-grid>

        {hasMore && (
          <s-stack gap="small-200" alignItems="center">
            <s-text color="subdued">Showing {visible.length} of {shown.length} widgets</s-text>
            <s-button onClick={() => setShowAll(true)}>Show all widgets</s-button>
          </s-stack>
        )}

        <s-text color="subdued">
          &quot;Add to store&quot; opens your Theme Editor with the block ready to add. Each widget has its own block with the same name
          as here. A few (Happy Customers Page, Review Pop-ups, Side Reviews Tab, Product Reviews) use the &quot;Reviews
          Showcase&quot; block: add it and pick the widget in its &quot;Show this widget&quot; setting. Each widget&apos;s
          appearance is saved independently.
        </s-text>

        <s-stack direction="inline" alignItems="center" justifyContent="center" gap="small-300">
          <s-text color="subdued">Need help setting up?</s-text>
          <s-link href="/how-to-install-widgets" target="_blank">How to install widgets</s-link>
        </s-stack>
      </s-stack>

      {guideWidget && (
        <WidgetGuideModal
          widget={guideWidget}
          shop={shop}
          apiKey={apiKey}
          installed={installed.has(guideWidget.key)}
          locked={isLocked(guideWidget)}
          onInstallClick={markInstalled}
          onClose={() => setGuideWidget(null)}
        />
      )}
    </SettingsPage>
  );
}
