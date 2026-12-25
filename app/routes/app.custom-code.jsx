import { useEffect, useState } from "react";
import SaveBar from "../components/SaveBar";
import { notify } from "../utils/dialogs";
import { useFetcher, useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { SHELL_C } from "../components/WidgetCustomizeShell";
import { useAdminT } from "../utils/adminTranslations";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import AdvancedPaywall from "../components/AdvancedPaywall";
import { Advanced, Card, Code, Mono, SettingsPage, Steps, Strong, Sub, row } from "../components/SettingsParts";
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

const PAYWALL_FEATURES = ["Inject custom CSS", "Inject custom JS", "PageFly & GemPages support", "Everything else in Advanced"];
const TABS = [["snippets", "Snippets"], ["language", "Language"], ["code", "Custom CSS & JS"], ["settings", "Star rating badge"]];
const STAR_DIV = '<div data-trust-product-id="{{ product.id }}"></div>';
const COUNT_SPAN = '<span data-trust-count="{{ product.id }}"></span>';
const ENGINE_SCRIPT = '<script src="/apps/review?type=widget-script" defer></script>';
const CSS_HINT = "/* Example: change review card border radius */\n.review-card {\n  border-radius: 16px;\n}";
const JS_HINT = "// Example: log when a review is submitted\ndocument.addEventListener('trust:review-submitted', function(e) {\n  console.log('Review submitted:', e.detail);\n});";
const editor = { width: "100%", boxSizing: "border-box", minHeight: 170, resize: "vertical", border: "1px solid #8a8a8a", borderRadius: 8, padding: 12, background: "#fdfdfd", font: "12px/18px ui-monospace, monospace" };

function Stars({ value, size, color }) {
  const line = { fontSize: size, lineHeight: 1, letterSpacing: 1, whiteSpace: "nowrap" };
  return (
    <span aria-label={`${value} out of 5 stars`} role="img" style={{ ...line, position: "relative", display: "inline-block", color: "#d9d9d9" }}>
      ★★★★★<span aria-hidden="true" style={{ ...line, position: "absolute", left: 0, top: 0, width: `${(value / 5) * 100}%`, overflow: "hidden", color }}>★★★★★</span>
    </span>
  );
}

function Snippets({ embedOn, embedUrl, infoDismissed, onDismiss }) {
  const themeButton = (primary) => (
    <s-button variant={primary ? "primary" : undefined} href={embedUrl} target="_top">{primary ? "Turn on in Theme Editor" : "Open Theme Editor"}</s-button>
  );
  return (
    <>
      {embedOn === false && !infoDismissed && (
        <s-banner tone="info" heading="Turn on the app embed first" dismissible onDismiss={onDismiss}>
          <s-paragraph>Snippets render once the Trust Reviews Engine app embed is on (Theme Editor &gt; App embeds). No block is needed, so they work on older (vintage) themes too.</s-paragraph>
        </s-banner>
      )}
      <Card
        title="Storefront script"
        note="Snippets need this script on your store. Turn on the Trust Reviews Engine app embed and it loads automatically on every page. Open the Theme Editor, make sure the embed is on, then press Save."
        action={embedOn ? <s-badge tone="success">App embed is on</s-badge> : themeButton(embedOn === false)}
      >
        {embedOn && <s-stack {...row}>{themeButton(false)}</s-stack>}
        <s-text>Can&apos;t use app embeds? Paste this just before <Mono>{"</body>"}</Mono> in <Mono>theme.liquid</Mono> instead:</s-text>
        <Code>{ENGINE_SCRIPT}</Code>
      </Card>
      <Card title="Custom shortcodes" note="These snippets let you place review widgets anywhere in your theme Liquid files, not just in the Theme Editor block areas. Copy the snippet and paste it into any .liquid file.">
        <Strong>Inline star rating</Strong>
        <Sub>Renders a compact star badge wherever you paste it: on collection cards, inside headings, under prices. Can be placed in any Liquid file.</Sub>
        <s-box background="subdued" borderRadius="base" padding="small-100">
          <s-stack gap="small-300"><Sub>Live preview, sample data</Sub><s-stack {...row} gap="small-200"><Stars value={4.6} size={18} color="#f59e0b" /><s-text>4.6 out of 5 based on 1,634 reviews</s-text></s-stack></s-stack>
        </s-box>
        <Code>{STAR_DIV}</Code>
        <Sub>Turn on the Trust Reviews Engine app embed (Theme Editor &gt; App embeds). That is all it needs, on any theme, including older (vintage) themes like Debut. Paste the snippet as many times as needed.</Sub>
        <s-divider />
        <Strong>Review count badge</Strong>
        <Sub>Shows only the review count as a number, e.g. &quot;1,634 reviews&quot;. Great for embedding inside product title sections or near the price.</Sub>
        <s-box background="subdued" borderRadius="base" padding="small-100">
          <s-stack gap="small-300"><Sub>Live preview, sample data</Sub><s-text><b>1,634</b> reviews</s-text></s-stack>
        </s-box>
        <Code>{COUNT_SPAN}</Code>
        <Sub>Turn on the Trust Reviews Engine app embed (Theme Editor &gt; App embeds). Works on any theme, including older (vintage) themes.</Sub>
      </Card>
      <Card title="Manual install (Edit code)" note="Prefer code over the Theme Editor block? Paste the widget div straight into your product template.">
        <Steps
          items={[
            { title: "Go to Theme Editor", body: "Navigate to Online Store → Themes and click Customize on your active theme." },
            { title: "Find your product template", body: "In the theme editor, navigate to Products → Default Product." },
            { title: "Edit code", body: <s-text>Click ⋮ → Edit code. Find <Mono>sections/main-product.liquid</Mono></s-text> },
            { title: "Paste the widget code", body: <Code>{STAR_DIV}</Code> },
            { title: "Save & preview", body: "Click Save, then view any product page to see your review widget live." },
          ]}
        />
      </Card>
      <Card title="How shortcodes work">
        <Steps
          items={[
            "Turn on the Trust Reviews Engine app embed in the Theme Editor (App embeds). Works on every theme, including older (vintage) themes.",
            "Paste the shortcode snippet in any Liquid file: product cards, section snippets, header/footer, anywhere.",
            "The app embed finds every snippet on the page and fills it with live ratings.",
          ]}
        />
      </Card>
    </>
  );
}

function Language({ value, onChange, title }) {
  return (
    <Card title={title} note="Controls the display language for the admin dashboard and all storefront widgets. Choose the language your customers speak.">
      <s-grid gridTemplateColumns="repeat(auto-fill, minmax(140px, 1fr))" gap="small-200">
        {Object.entries(LANG_LABELS).map(([id, label]) => (
          <s-clickable key={id} padding="small-100" borderRadius="base" border="base" background={value === id ? "subdued" : "transparent"} aria-pressed={value === id} onClick={() => onChange(id)}>
            <s-grid gridTemplateColumns="1fr auto" alignItems="center"><s-text type={value === id ? "strong" : "generic"}>{label}</s-text>{value === id ? <s-icon type="check" /> : <span />}</s-grid>
          </s-clickable>
        ))}
      </s-grid>
      <Sub>Changes take effect immediately on the storefront. No need to republish your theme.</Sub>
    </Card>
  );
}

function CssJs({ css, js, setCss, setJs, embedOn, t }) {
  return (
    <>
      {embedOn !== true && (
        <s-banner tone="warning" heading="One-time setup required">
          <s-paragraph>On the Home page click Install Widget → Continue to Theme Editor → Save. That turns on the Trust Reviews app embed, which loads your CSS and JS on every page. You only need to do this once.</s-paragraph>
        </s-banner>
      )}
      <Card title={t.customCss} note="Styles are injected via a <style> tag on every storefront page once the Trust Reviews app embed is on.">
        <textarea aria-label={t.customCss} spellCheck={false} style={editor} placeholder={CSS_HINT} value={css} onChange={(e) => setCss(e.target.value)} />
      </Card>
      <Card title={t.customJs} note="Script is injected into the page head as a <script> tag. Runs after the page has loaded.">
        <textarea aria-label={t.customJs} spellCheck={false} style={editor} placeholder={JS_HINT} value={js} onChange={(e) => setJs(e.target.value)} />
      </Card>
    </>
  );
}

export default function CustomCodePage() {
  const { shop, apiKey, lang: initialLang, customCss: initialCss, customJs: initialJs, isPro, badgeSettings, initialTab } = useLoaderData();

  const t = useAdminT();
  const [tab, setTab]         = useState(TABS.some(([id]) => id === initialTab) ? initialTab : "snippets");
  const [lang, setLang]       = useState(initialLang);
  const [css, setCss]         = useState(initialCss);
  const [js, setJs]           = useState(initialJs);
  const [infoDismissed, setInfoDismissed]   = useState(false);
  const [errorDismissed, setErrorDismissed] = useState(false);

  const fetcher     = useFetcher();
  const langFetcher = useFetcher();
  // Same request as the dashboard's Store setup card: is the app embed on?
  const themeStatus = useFetcher({ key: "theme-status" });
  useEffect(() => { if (!themeStatus.data) themeStatus.load("/app/theme-status"); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const embedOn = themeStatus.data ? Boolean(themeStatus.data.embedOn) : undefined;
  const embedUrl = `https://${shop}/admin/themes/current/editor?context=apps&activateAppId=${encodeURIComponent(apiKey)}/app-embed`;

  const [savedCss, setSavedCss] = useState(initialCss);
  const [savedJs, setSavedJs]   = useState(initialJs);
  useEffect(() => {
    if (fetcher.data?.success === true) { notify("Saved"); setSavedCss(css); setSavedJs(js); }
    if (fetcher.data?.success === false) setErrorDismissed(false);
  }, [fetcher.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const changeLanguage = (key) => {
    setLang(key);
    langFetcher.submit(
      { actionType: "language", language: key },
      { method: "POST", encType: "application/json" },
    );
  };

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
    <SettingsPage title={t.customCodeTitle} badge={tab === "code" && <Advanced />}>
      <SaveBar id="custom-code-save-bar" dirty={codeDirty} saving={codeSaving} onSave={saveCode} onDiscard={discardCode} saveLabel={t.saveCode} discardLabel="Discard" />
      <s-stack {...row} gap="small-300">
        {TABS.map(([id, label]) => (
          <s-button key={id} variant={tab === id ? "secondary" : "tertiary"} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</s-button>
        ))}
      </s-stack>
      {fetcher.data?.success === false && !errorDismissed && (
        <s-banner tone="critical" heading="Couldn't save your changes" dismissible onDismiss={() => setErrorDismissed(true)}>
          <s-paragraph>{fetcher.data.message || "Something went wrong. Please try again."}</s-paragraph>
        </s-banner>
      )}
      {tab === "snippets" && <Snippets embedOn={embedOn} embedUrl={embedUrl} infoDismissed={infoDismissed} onDismiss={() => setInfoDismissed(true)} />}
      {tab === "language" && <Language value={lang} onChange={changeLanguage} title={t.appLanguage} />}
      {tab === "code" && (isPro ? (
        <CssJs css={css} js={js} setCss={setCss} setJs={setJs} embedOn={embedOn} t={t} />
      ) : (
        <>
          <s-banner tone="warning" heading="Custom CSS & JS needs the Advanced plan">
            <s-paragraph>Upgrade your plan to save custom code. Your existing code stays as it is.</s-paragraph>
          </s-banner>
          <AdvancedPaywall
            title="Custom CSS/JS — Advanced Plan"
            description="Add custom styles or scripts that run on your storefront alongside the review widgets."
            features={PAYWALL_FEATURES}
            accentColor={SHELL_C.accent}
          />
        </>
      ))}
      {tab === "settings" && <StarBadgeSettings settings={badgeSettings} />}
    </SettingsPage>
  );
}
