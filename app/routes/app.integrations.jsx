// app/routes/app.integrations.jsx
import { Link, useLoaderData, useNavigate } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { PROVIDER_META, GOOGLE_PROVIDER_KEYS } from "../utils/providers";
import { APP_SETTINGS, isSettingOn } from "../utils/appSettings.server";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import AdvancedPaywall from "../components/AdvancedPaywall";
import ProBadge from "../components/ProBadge";
import { BRAND } from "../utils/brand";

export async function loader({ request }) {
  const { session } = await authenticate.admin(request);
  const isPro = await hasAdvancedAccess(session.shop);

  const rows = await db.integration.findMany({
    where: { shop: session.shop },
    select: { provider: true, connected: true },
  });

  const connectedByProvider = Object.fromEntries(rows.map((r) => [r.provider, r.connected]));
  const googleOn = await isSettingOn(APP_SETTINGS.googleIntegrations);
  return { connectedByProvider, isPro, googleOn };
}

const C = {
  bg: "#F1F1F1", surface: "#ffffff", border: "#e5e4ec",
  text: BRAND.navy, muted: "#5C5F62",
  green: "#1f7a4d", greenLt: "#e7f4ec",
  onAccent: BRAND.onBlue, accentText: BRAND.blueText,
};

// Sections on the gallery, in display order. A provider not listed here
// falls into "More integrations" so a new one never disappears.
const CATEGORIES = [
  { title: "Email & SMS marketing", hint: "Trigger flows and campaigns when customers leave reviews.", keys: ["klaviyo", "omnisend", "mailchimp", "hubspot"] },
  { title: "Automation", hint: "Connect review events to workflows and other apps.", keys: ["shopify_flow", "webhook"] },
  { title: "Translation", hint: "Show reviews in each shopper's language.", keys: ["azure_translator"] },
  { title: "Google", hint: "Share your reviews with Google Shopping.", keys: ["google_merchant", "google_feed"] },
];

function ProviderCard({ providerKey, provider, connected }) {
  const navigate = useNavigate();
  return (
    <div
      onClick={() => navigate(`/app/integrations/${providerKey}`)}
      style={{
        background: C.surface, borderRadius: 14, border: `1px solid ${C.border}`,
        overflow: "hidden", cursor: "pointer", display: "flex", flexDirection: "column",
        boxShadow: "0 1px 3px rgba(0,0,0,.05)", transition: "transform .15s, box-shadow .15s",
      }}
      onMouseEnter={(e) => { e.currentTarget.style.transform = "translateY(-2px)"; e.currentTarget.style.boxShadow = "0 8px 20px rgba(0,0,0,.08)"; }}
      onMouseLeave={(e) => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.boxShadow = "0 1px 3px rgba(0,0,0,.05)"; }}
     className="tr-app-routes-app-integrations-div-1">
      <div style={{
        height: 84, background: provider.bg, display: "flex",
        alignItems: "center", justifyContent: "center", fontSize: 32, position: "relative",
      }} className="tr-app-routes-app-integrations-div-2">
        <span style={{
          width: 56, height: 56, borderRadius: "50%",
          background: "rgba(255,255,255,.75)", color: C.text,
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 18, fontWeight: 600,
        }} className="tr-app-routes-app-integrations-span-3">
          {provider.logo
            ? <img src={provider.logo} alt={provider.label} width={30} height={30} style={{ objectFit: "contain" }} />
            : provider.label.charAt(0).toUpperCase()}
        </span>
        {connected && (
          <span style={{
            position: "absolute", top: 10, right: 10, fontSize: 11, fontWeight: 600,
            background: C.greenLt, color: C.green, borderRadius: 20, padding: "3px 10px",
          }} className="tr-app-routes-app-integrations-span-4">✓ Connected</span>
        )}
      </div>
      <div style={{ padding: "16px 18px", flex: 1, display: "flex", flexDirection: "column", gap: 8 }} className="tr-app-routes-app-integrations-div-5">
        <div style={{ fontSize: 15, fontWeight: 600, color: C.text }} className="tr-app-routes-app-integrations-div-6">{provider.label}</div>
        <div title={provider.description} style={{ fontSize: 12.5, color: C.muted, lineHeight: 1.5, flex: 1, display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden", minHeight: 56 }} className="tr-app-routes-app-integrations-div-7">{provider.description}</div>
        <Link
          to={`/app/integrations/${providerKey}`}
          onClick={(e) => e.stopPropagation()}
          style={{
            fontSize: 12, fontWeight: 600, color: connected ? "#fff" : "#303030",
            background: connected ? "#303030" : "transparent",
            border: connected ? "none" : `1px solid ${C.border}`,
            borderRadius: 8, padding: "7px 14px", textDecoration: "none", alignSelf: "flex-start",
          }}
        >
          {connected ? "Manage" : "Connect"}
        </Link>
      </div>
    </div>
  );
}

export default function IntegrationsGalleryPage() {
  const { connectedByProvider, isPro, googleOn } = useLoaderData();

  if (!isPro) {
    return (
      <div style={{ fontFamily: "var(--app-font-family)", background: C.bg, minHeight: "100vh", padding: 28 }} className="tr-app-routes-app-integrations-div-8">
        <AdvancedPaywall
          title="Integrations — Advanced Plan"
          description="Connect an email platform to sync review and Q&A events for automations."
          features={[
            "Klaviyo, Omnisend, Mailchimp, HubSpot, Zapier/Webhook & Shopify Flow",
            ...(googleOn ? ["Google Merchant Center sync"] : []),
            "Azure Translator",
            "Everything else in Advanced",
          ]}
          accentColor="#303030"
        />
      </div>
    );
  }

  const visible = Object.keys(PROVIDER_META).filter((key) => googleOn || !GOOGLE_PROVIDER_KEYS.has(key));
  const listed = new Set(CATEGORIES.flatMap((c) => c.keys));
  const sections = [
    ...CATEGORIES.map((c) => ({ ...c, keys: c.keys.filter((k) => visible.includes(k)) })),
    { title: "More integrations", hint: "", keys: visible.filter((k) => !listed.has(k)) },
  ].filter((c) => c.keys.length > 0);
  const connectedCount = visible.filter((k) => connectedByProvider[k]).length;

  return (
    <div style={{ fontFamily: "var(--app-font-family)", background: C.bg, minHeight: "100vh", padding: 28 }} className="tr-app-routes-app-integrations-div-9">
      <h1 style={{ fontSize: 24, fontWeight: 600, color: C.text, margin: "0 0 4px" }} className="tr-app-routes-app-integrations-h1-10">Integrations<ProBadge /></h1>
      <p style={{ fontSize: 13, color: C.muted, margin: "0 0 20px" }} className="tr-app-routes-app-integrations-p-11">
        Connect an email platform to sync review and Q&amp;A events for automations.
      </p>

      {connectedCount > 0 && (
        <p style={{ fontSize: 12.5, color: C.green, fontWeight: 600, margin: "-8px 0 20px" }}>
          ✓ {connectedCount} connected
        </p>
      )}

      {sections.map((section, i) => (
        <section key={section.title} style={{ marginBottom: 28 }}>
          <h2 style={{ fontSize: 15, fontWeight: 600, color: C.text, margin: "0 0 2px" }}>{section.title}</h2>
          {section.hint && <p style={{ fontSize: 12.5, color: C.muted, margin: "0 0 12px" }}>{section.hint}</p>}
          <div style={{
            display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
            gap: 16,
          }} className={i === 0 ? "tr-app-routes-app-integrations-div-12" : undefined}>
            {section.keys.map((key) => (
              <ProviderCard
                key={key}
                providerKey={key}
                provider={PROVIDER_META[key]}
                connected={Boolean(connectedByProvider[key])}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
