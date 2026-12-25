// app/routes/app.integrations.jsx
import { useLoaderData, useNavigate } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { PROVIDER_META, GOOGLE_PROVIDER_KEYS, AI_PROVIDER_KEYS } from "../utils/providers";
import { APP_SETTINGS, isSettingOn } from "../utils/appSettings.server";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import AdvancedPaywall from "../components/AdvancedPaywall";
import { Card, ProviderLogo, SettingsPage, Strong, Sub, row } from "../components/SettingsParts";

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

// Sections on the gallery, in display order. A provider not listed here
// falls into "More integrations" so a new one never disappears.
const CATEGORIES = [
  { title: "Email & SMS marketing", hint: "Trigger flows and campaigns when customers leave reviews.", keys: ["klaviyo", "omnisend", "mailchimp", "hubspot"] },
  { title: "Automation", hint: "Connect review events to workflows and other apps.", keys: ["shopify_flow", "webhook"] },
  { title: "AI", hint: "Connect your own ChatGPT, Claude or Gemini account. All AI features in the app run on it.", keys: AI_PROVIDER_KEYS },
  { title: "Translation", hint: "Show reviews in each shopper's language.", keys: ["azure_translator"] },
  { title: "Google", hint: "Share your reviews with Google Shopping.", keys: ["google_merchant", "google_feed"] },
];

// One card per group, one row per integration.
function Group({ title, hint, keys, connectedByProvider }) {
  const navigate = useNavigate();
  return (
    <Card title={title} note={hint || undefined}>
      {keys.map((key, i) => {
        const provider = PROVIDER_META[key];
        const connected = Boolean(connectedByProvider[key]);
        return (
          <s-stack key={key} gap="base">
            {i > 0 && <s-divider />}
            <s-grid gridTemplateColumns="auto 1fr auto" gap="base" alignItems="center">
              <ProviderLogo provider={provider} />
              <s-stack gap="small-400">
                <s-stack {...row} gap="small-200"><Strong>{provider.label}</Strong>{connected && <s-badge tone="success">Connected</s-badge>}</s-stack>
                <Sub>{provider.description}</Sub>
              </s-stack>
              <s-button onClick={() => navigate(`/app/integrations/${key}`)} accessibilityLabel={`${connected ? "Manage" : "Connect"} ${provider.label}`}>{connected ? "Manage" : "Connect"}</s-button>
            </s-grid>
          </s-stack>
        );
      })}
    </Card>
  );
}

export default function IntegrationsGalleryPage() {
  const { connectedByProvider, isPro, googleOn } = useLoaderData();
  const aiGroup = CATEGORIES.find((c) => c.title === "AI");

  if (!isPro) {
    return (
      <SettingsPage title="Integrations" advanced intro="Connect an email platform to sync review and Q&A events for automations.">
        {/* AI connections are open on every plan (Free AI summary uses them). */}
        <Group title={aiGroup.title} hint={aiGroup.hint} keys={AI_PROVIDER_KEYS} connectedByProvider={connectedByProvider} />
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
      </SettingsPage>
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
    <SettingsPage
      title="Integrations"
      advanced
      badge={connectedCount > 0 && <s-badge tone="success">{connectedCount} connected</s-badge>}
      intro="Connect an email platform to sync review and Q&A events for automations."
    >
      {sections.map((section) => (
        <Group key={section.title} {...section} connectedByProvider={connectedByProvider} />
      ))}
    </SettingsPage>
  );
}
