// app/routes/app.integrations_.$provider.jsx
import { useEffect, useRef, useState } from "react";
import { useLoaderData, useFetcher, useNavigate, redirect } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { PROVIDER_META, GOOGLE_PROVIDER_KEYS, AI_PROVIDER_KEYS } from "../utils/providers";
import { APP_SETTINGS, isSettingOn } from "../utils/appSettings.server";
import { TESTERS, getMailchimpLists } from "../utils/integrations.server";
import { syncAllApprovedReviews } from "../utils/google-merchant.server";
import { generateFeedToken, buildFeedUrl } from "../utils/google-feed.server";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import AdvancedPaywall from "../components/AdvancedPaywall";
import { confirmDialog, notify } from "../utils/dialogs";
import ResultBanner from "../components/ResultBanner";
import { useActionFeedback } from "../utils/useActionFeedback";
import SaveBar from "../components/SaveBar";
import LocalDate from "../components/LocalDate";
import PolarisSelect from "../components/PolarisSelect";
import { PTextField } from "../components/PolarisFields";
import { Card, Code, Mono, ProviderLogo, SettingsPage, Steps, Strong, Sub, flag, row } from "../components/SettingsParts";

function maskKey(key) {
  if (!key || key.length <= 10) return "••••••••";
  return key.slice(0, 6) + "••••••••" + key.slice(-4);
}

export const loader = async ({ request, params }) => {
  const { session } = await authenticate.admin(request);
  const providerKey = params.provider;
  const meta = PROVIDER_META[providerKey];
  if (!meta) throw redirect("/app/integrations");
  if (GOOGLE_PROVIDER_KEYS.has(providerKey) && !(await isSettingOn(APP_SETTINGS.googleIntegrations))) {
    throw redirect("/app/integrations");
  }

  // AI providers are open on every plan: the Free AI summary widget runs on
  // the merchant's own AI key too. Every other integration is Advanced.
  const isPro = AI_PROVIDER_KEYS.includes(providerKey) || (await hasAdvancedAccess(session.shop));
  if (!isPro) return { providerKey, provider: meta, isPro };

  const integration = await db.integration.findUnique({
    where: { shop_provider: { shop: session.shop, provider: providerKey } },
  });

  // For Mailchimp: pre-load available audiences if key is saved
  let mailchimpLists = [];
  if (providerKey === "mailchimp" && integration?.apiKey) {
    mailchimpLists = await getMailchimpLists(integration.apiKey).catch(() => []);
  }

  // Build the new-format Shopify admin base URL: admin.shopify.com/store/{slug}
  const shopSlug = session.shop.replace(".myshopify.com", "");
  const adminBase = `https://admin.shopify.com/store/${shopSlug}`;

  return {
    providerKey,
    provider: meta,
    isPro,
    shop:           session.shop,
    adminBase,
    hasKey:         Boolean(integration?.apiKey && integration.apiKey !== "enabled"),
    maskedKey:      integration?.apiKey && integration.apiKey !== "enabled" ? maskKey(integration.apiKey) : null,
    listId:         integration?.listId ?? "",
    connected:      integration?.connected ?? false,
    lastError:      integration?.lastError ?? null,
    lastCheckedAt:  integration?.lastCheckedAt ?? null,
    mailchimpLists,
    feedUrl:
      providerKey === "google_feed" && integration?.apiKey
        ? buildFeedUrl(process.env.SHOPIFY_APP_URL || new URL(request.url).origin, session.shop, integration.apiKey)
        : null,
    googleServiceAccountEmail:
      providerKey === "google_merchant" ? process.env.GOOGLE_MERCHANT_SERVICE_ACCOUNT_EMAIL || null : null,
  };
};

export const action = async ({ request, params }) => {
  const { session } = await authenticate.admin(request);
  const providerKey = params.provider;
  const meta = PROVIDER_META[providerKey];
  const test = TESTERS[providerKey];
  if (!meta || !test) throw redirect("/app/integrations");
  if (GOOGLE_PROVIDER_KEYS.has(providerKey) && !(await isSettingOn(APP_SETTINGS.googleIntegrations))) {
    return { ok: false, message: "This integration isn't available right now." };
  }

  const isPro = AI_PROVIDER_KEYS.includes(providerKey) || (await hasAdvancedAccess(session.shop));
  if (!isPro) return { ok: false, message: "Integrations require the Advanced plan." };

  const formData = await request.formData();
  const actionType = formData.get("actionType");
  const where = { shop_provider: { shop: session.shop, provider: providerKey } };

  // Shopify Flow: just toggle enabled/disabled (no real API key)
  if (providerKey === "shopify_flow") {
    if (actionType === "enable") {
      await db.integration.upsert({
        where,
        update: { apiKey: "enabled", connected: true, lastError: null, lastCheckedAt: new Date() },
        create: { shop: session.shop, provider: providerKey, apiKey: "enabled", connected: true, lastCheckedAt: new Date() },
      });
      return { ok: true, message: "Shopify Flow triggers enabled. Deploy the extension to activate them." };
    }
    if (actionType === "disable") {
      await db.integration.delete({ where }).catch(() => {});
      return { ok: true, message: "Shopify Flow triggers disabled." };
    }
    if (actionType === "test_trigger") {
      const { sendFlowEvent } = await import("../utils/flow.server");
      const handle = formData.get("handle") || "review-submitted";
      try {
        await sendFlowEvent(session.shop, {
          metricName: handle === "review-approved" ? "Review Approved" : "Review Submitted",
          email: "test@example.com",
          properties: {
            customer: "Test Customer",
            rating: 5,
            comment: "This is a test event fired from the Trust Reviews integration page.",
            productId: "000000000",
            status: handle === "review-approved" ? "approved" : "pending",
          },
        });
        return { ok: true, message: `✓ Test event "${handle}" sent successfully. Check Shopify Admin → Marketing → Automations → Activity log.` };
      } catch (err) {
        return { ok: false, message: `Failed to send test event: ${err.message}` };
      }
    }
    return null;
  }

  // Google Reviews Feed: the "key" is a private token embedded in the feed URL
  if (providerKey === "google_feed") {
    if (actionType === "create" || actionType === "regenerate") {
      await db.integration.upsert({
        where,
        update: { apiKey: generateFeedToken(), connected: true, lastError: null, lastCheckedAt: new Date() },
        create: { shop: session.shop, provider: providerKey, apiKey: generateFeedToken(), connected: true, lastCheckedAt: new Date() },
      });
      return { ok: true, message: actionType === "create" ? "Feed link created." : "New feed link created. Update it in Merchant Center — the old link no longer works." };
    }
    if (actionType === "disconnect") {
      await db.integration.delete({ where }).catch(() => {});
      return { ok: true, message: "Feed link removed." };
    }
    return null;
  }

  if (actionType === "save") {
    const apiKey = String(formData.get("apiKey") || "").trim();
    const listId = String(formData.get("listId") || "").trim();
    if (!apiKey) return { ok: false, message: "Enter an API key." };
    if (meta.requiresListId && !meta.listIdOptional && !listId) return { ok: false, message: `Enter your ${meta.listIdLabel || "value"}.` };

    await db.integration.upsert({
      where,
      update: { apiKey, listId: listId || null, connected: false, lastError: null, lastCheckedAt: null },
      create: { shop: session.shop, provider: providerKey, apiKey, listId: listId || null },
    });
    return { ok: true, message: "Settings saved. Click Test Connection to verify." };
  }

  if (actionType === "test") {
    const integration = await db.integration.findUnique({ where });
    if (!integration?.apiKey) return { ok: false, message: "Save an API key first." };

    const result = await test(integration.apiKey, integration.listId);
    await db.integration.update({
      where,
      data: { connected: result.ok, lastError: result.ok ? null : result.error, lastCheckedAt: new Date() },
    });
    return {
      ok: result.ok,
      message: result.ok ? `Connected to ${meta.label} successfully.` : `Connection failed: ${result.error}`,
    };
  }

  if (actionType === "disconnect") {
    await db.integration.delete({ where }).catch(() => {});
    return { ok: true, message: `${meta.label} integration removed.` };
  }

  if (providerKey === "google_merchant" && actionType === "sync_all") {
    const integration = await db.integration.findUnique({ where });
    if (!integration?.apiKey) return { ok: false, message: "Save a Merchant Center ID first." };
    try {
      const { sent, failed } = await syncAllApprovedReviews(session.shop, integration.apiKey);
      return { ok: true, message: `Synced ${sent} review(s) to Google Merchant Center${failed ? `, ${failed} failed` : ""}.` };
    } catch (err) {
      return { ok: false, message: `Sync failed: ${err.message}` };
    }
  }

  return null;
};

const ResultLine = ({ result, lastError }) => (
  <>
    <ResultBanner ok={result?.ok} message={result?.message} okTitle="Connected" failedTitle="Connection problem" />
    {!result && lastError && <ResultBanner ok={false} message={`Last check failed: ${lastError}`} failedTitle="Connection problem" />}
  </>
);

function SetupGuide({ provider }) {
  if (!provider.guide) return null;
  return (
    <Card title={`How to set up ${provider.label}`}>
      <Steps items={provider.guide.steps} />
      {provider.guide.notes?.length > 0 && (
        <>
          <s-divider />
          {provider.guide.notes.map((note, i) => <Sub key={i}>{note}</Sub>)}
        </>
      )}
    </Card>
  );
}

const FLOW_CREATE = [
  'Click "Create workflow" (top-right inside Flow).',
  'Click "Select a trigger", search for "Trust Reviews", then choose Review Submitted or Review Approved.',
  'Click the "+" button and choose an action: Send email (Shopify Email), Add Klaviyo event, Add Mailchimp tag, etc.',
  'Click "Turn on workflow". It will now fire automatically on every review.',
];
const FLOW_VERIFY = [
  "Create and turn on a workflow in Flow (steps above).",
  "Come back here and click Send test on a trigger.",
  'Go back to Flow, open your workflow and click "Recent runs" in the left sidebar.',
  "You'll see a run with test@example.com, confirming the trigger fired correctly.",
];
const FLOW_BUILD = [
  "In Shopify admin go to Marketing → Automations → Create automation.",
  "Choose Browse templates or start from scratch.",
  "Set the trigger to Trust Reviews: Review Submitted (or Review Approved).",
  "Add an action: Send email via Shopify Email, Add Klaviyo event, Add Mailchimp tag, etc.",
  "Turn on the automation. It fires automatically on every new review.",
];

/* ── Shopify Flow page ── */
function FlowPage({ provider, connected, lastCheckedAt, fetcher, adminBase }) {
  const busy = fetcher.state !== "idle";
  const pendingAction = fetcher.formData?.get("actionType");
  const pendingHandle = fetcher.formData?.get("handle");
  const result = fetcher.data;

  const submit = (actionType, extra = {}) => {
    const fd = new FormData();
    fd.set("actionType", actionType);
    Object.entries(extra).forEach(([k, v]) => fd.set(k, v));
    fetcher.submit(fd, { method: "post" });
  };

  return (
    <>
      <Card
        title={connected ? "Triggers enabled" : "Triggers are off"}
        note={connected && lastCheckedAt ? <>Since <LocalDate value={lastCheckedAt} /></> : undefined}
        action={<ProviderLogo provider={provider} />}
      >
        <s-stack {...row} gap="small-200">
          <s-button variant="primary" href={`${adminBase}/apps/flow`} target="_blank">Open Shopify Flow</s-button>
          {connected
            ? <s-button tone="critical" onClick={() => submit("disable")} disabled={flag(busy)}>Disable Flow triggers</s-button>
            : <s-button onClick={() => submit("enable")} loading={flag(busy && pendingAction === "enable")} disabled={flag(busy)}>Enable Flow triggers</s-button>}
        </s-stack>
        <Sub>Flow is installed. Open it, then follow the setup steps below.</Sub>
        <ResultBanner ok={result?.ok} message={result?.message} okTitle="Connected" failedTitle="Connection problem" />
      </Card>

      <Card title="Available triggers">
        {provider.triggers.map((t, i) => (
          <s-stack key={t.handle} gap="base">
            {i > 0 && <s-divider />}
            <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="center">
              <s-stack gap="small-400">
                <s-stack {...row} gap="small-200"><Strong>{t.label}</Strong><Mono>{t.handle}</Mono></s-stack>
                <Sub>{t.description}</Sub>
              </s-stack>
              <s-button
                icon="play"
                disabled={flag(busy || !connected)}
                loading={flag(pendingAction === "test_trigger" && pendingHandle === t.handle)}
                accessibilityLabel={connected ? `Send a test ${t.label} event` : "Enable triggers first"}
                onClick={() => submit("test_trigger", { handle: t.handle })}
              >
                Send test
              </s-button>
            </s-grid>
          </s-stack>
        ))}
      </Card>
      <Card title="How to create a workflow in Flow"><Steps items={FLOW_CREATE} /></Card>
      <Card title="Verify it's working"><Steps items={FLOW_VERIFY} /></Card>
      <Card title="How to build a Flow automation"><Steps items={FLOW_BUILD} /></Card>
    </>
  );
}

/* ── Google Reviews Feed page ── */
function FeedPage({ provider, feedUrl, connected, fetcher }) {
  const busy = fetcher.state !== "idle";
  const result = fetcher.data;
  const submit = (actionType) => fetcher.submit({ actionType }, { method: "post" });

  return (
    <>
      <Card title={connected ? "Feed link active" : "No feed link yet"} action={<ProviderLogo provider={provider} />}>
        {feedUrl ? (
          <>
            <Code>{feedUrl}</Code>
            <s-grid gridTemplateColumns="1fr auto" gap="base">
              <s-stack {...row} gap="small-200">
                <s-button href={feedUrl} target="_blank">Preview feed</s-button>
                <s-button disabled={flag(busy)} onClick={async () => { if (await confirmDialog("The current link will stop working.", { title: "Regenerate link?", confirmLabel: "Regenerate", destructive: true })) submit("regenerate"); }}>Regenerate</s-button>
              </s-stack>
              <s-button tone="critical" disabled={flag(busy)} onClick={async () => { if (await confirmDialog("The feed link will stop working.", { title: "Remove the feed link?", confirmLabel: "Remove", destructive: true })) submit("disconnect"); }}>Disconnect</s-button>
            </s-grid>
          </>
        ) : (
          <s-stack {...row}><s-button variant="primary" loading={flag(busy)} onClick={() => submit("create")}>Create feed link</s-button></s-stack>
        )}
        <ResultBanner ok={result?.ok} message={result?.message} okTitle="Connected" failedTitle="Connection problem" />
      </Card>
      <SetupGuide provider={provider} />
    </>
  );
}

/* ── Klaviyo / Mailchimp / AI / Translator page ── */
function ApiKeyPage({ provider, providerKey, hasKey, maskedKey, listId: savedListId, connected, lastError, lastCheckedAt, mailchimpLists, googleServiceAccountEmail, fetcher }) {
  const [apiKey, setApiKey] = useState("");
  const [listId, setListId] = useState(savedListId || "");

  const busy = fetcher.state !== "idle";
  const pendingAction = fetcher.formData?.get("actionType");
  const result = fetcher.data;

  // Contextual Save Bar: shown while a new key is typed or the audience / ID differs from the saved one.
  const dirty = apiKey.trim() !== "" || listId !== (savedListId || "");
  const savingRef = useRef(false);
  useEffect(() => {
    if (!result || !savingRef.current) return;
    savingRef.current = false;
    if (result.ok) setApiKey("");
  }, [result]);
  const discard = () => { setApiKey(""); setListId(savedListId || ""); };

  const submit = (actionType) => {
    const fd = new FormData();
    fd.set("actionType", actionType);
    if (actionType === "save") { fd.set("apiKey", apiKey); fd.set("listId", listId); savingRef.current = true; }
    fetcher.submit(fd, { method: "post" });
  };
  const save = () => (apiKey.trim() ? submit("save") : notify("Enter your API key to save these changes.", { isError: true }));

  return (
    <>
      <SaveBar id="integration-save-bar" dirty={dirty} saving={busy && pendingAction === "save"} onSave={save} onDiscard={discard} saveLabel="Save" discardLabel="Discard" />
      <Card
        title="Connection"
        note={lastCheckedAt ? <>Last checked <LocalDate value={lastCheckedAt} /></> : undefined}
        action={<ProviderLogo provider={provider} />}
      >
        {providerKey === "azure_translator" && (
          <s-banner tone="info" heading="Step 1: create a Translator resource in Azure">
            <s-paragraph>
              Azure Portal → Create a resource → &quot;Translator&quot; → deploy it, then open Keys and Endpoint to copy KEY 1 and the Region below. Azure bills per character translated (a free tier is included).{" "}
              <s-link href={provider.pricingUrl} target="_blank">View Azure Translator pricing</s-link>
            </s-paragraph>
          </s-banner>
        )}
        {providerKey === "google_merchant" && (
          <s-banner tone="info" heading="Step 1: add this account as a Merchant Center user">
            <s-stack gap="small-200">
              <Mono>{googleServiceAccountEmail || "Not configured yet — set GOOGLE_MERCHANT_SERVICE_ACCOUNT_EMAIL"}</Mono>
              <s-paragraph>Merchant Center → Settings → Account access → Add user → paste the email above with Standard access.</s-paragraph>
            </s-stack>
          </s-banner>
        )}

        <PTextField
          as={providerKey === "google_merchant" ? "s-text-field" : "s-password-field"}
          label={provider.keyLabel || "API Key"}
          placeholder={hasKey ? maskedKey : provider.keyPlaceholder}
          details={provider.keyHelp}
          autocomplete="off"
          value={apiKey}
          onInput={setApiKey}
          onEnter={save}
        />

        {provider.requiresListId && (mailchimpLists.length > 0 ? (
          <PolarisSelect
            label={provider.listIdLabel}
            details={provider.listIdHelp}
            value={listId}
            onChange={setListId}
            options={[{ value: "", label: "Choose an audience" }, ...mailchimpLists.map((l) => ({ value: l.id, label: `${l.name} (${l.id})` }))]}
          />
        ) : (
          <PTextField label={provider.listIdLabel} placeholder={provider.listIdPlaceholder} details={provider.listIdHelp} value={listId} onInput={setListId} />
        ))}

        <s-grid gridTemplateColumns="1fr auto" gap="base">
          <s-stack {...row} gap="small-200">
            <s-button variant="primary" disabled={flag(!dirty || busy)} loading={flag(busy && pendingAction === "save")} onClick={save}>Save</s-button>
            <s-button disabled={flag(busy || !hasKey)} loading={flag(busy && pendingAction === "test")} onClick={() => submit("test")}>Test connection</s-button>
            {providerKey === "google_merchant" && connected && (
              <s-button disabled={flag(busy)} loading={flag(busy && pendingAction === "sync_all")} onClick={() => submit("sync_all")}>Sync existing approved reviews now</s-button>
            )}
          </s-stack>
          {connected ? (
            <s-button tone="critical" disabled={flag(busy)} onClick={async () => { if (await confirmDialog("This integration will be disconnected.", { title: "Remove integration?", confirmLabel: "Remove", destructive: true })) submit("disconnect"); }}>Disconnect</s-button>
          ) : <span />}
        </s-grid>
        <ResultLine result={result} lastError={lastError} />
      </Card>

      <SetupGuide provider={provider} />

      {providerKey === "azure_translator" ? (
        <Card title="What gets translated">
          <s-unordered-list>
            <s-list-item>Review title and comment text, shown to each shopper in their storefront language</s-list-item>
            <s-list-item>Your store reply to a review</s-list-item>
            <s-list-item>Questions &amp; Answers content</s-list-item>
          </s-unordered-list>
          <Sub>Only the customer-facing display changes; the original text saved in your dashboard is never modified. Each piece of text is translated once per language and cached, so editing a review or reply is the only thing that re-triggers a translation.</Sub>
        </Card>
      ) : (
        <Card title={`Events sent to ${provider.label}`}>
          <s-unordered-list>
            <s-list-item><b>Review Submitted:</b> fires when a customer submits a new review</s-list-item>
            <s-list-item><b>Review Approved:</b> fires when you approve a review in the dashboard</s-list-item>
          </s-unordered-list>
        </Card>
      )}
    </>
  );
}

export default function IntegrationSettingsPage() {
  const { providerKey, provider, isPro, adminBase, hasKey, maskedKey, listId, connected, lastError, lastCheckedAt, mailchimpLists, googleServiceAccountEmail, feedUrl } = useLoaderData();
  const fetcher = useFetcher();
  const navigate = useNavigate();
  // Success -> toast. Failures already show as the red banner on the page itself.
  useActionFeedback(fetcher.data, { silent: (r) => r.ok === false });
  const back = { label: "Integrations", onClick: () => navigate("/app/integrations") };

  if (!isPro) {
    return (
      <SettingsPage title={provider.label} back={back}>
        <AdvancedPaywall
          title={`${provider.label} — Advanced Plan`}
          description="Integrations are part of the Advanced plan."
          features={[
            "Klaviyo, Omnisend, Mailchimp, HubSpot, Zapier/Webhook & Shopify Flow",
            "Google Merchant Center sync",
            "Azure Translator",
            "Everything else in Advanced",
          ]}
          accentColor="#303030"
        />
      </SettingsPage>
    );
  }

  return (
    <SettingsPage
      title={provider.label}
      intro={provider.description}
      back={back}
      badge={<s-badge tone={connected ? "success" : "neutral"}>{connected ? "Connected" : "Not connected"}</s-badge>}
    >
      {providerKey === "shopify_flow" ? (
        <FlowPage provider={provider} connected={connected} lastCheckedAt={lastCheckedAt} fetcher={fetcher} adminBase={adminBase} />
      ) : providerKey === "google_feed" ? (
        <FeedPage provider={provider} feedUrl={feedUrl} connected={connected} fetcher={fetcher} />
      ) : (
        <ApiKeyPage
          provider={provider} providerKey={providerKey}
          hasKey={hasKey} maskedKey={maskedKey} listId={listId}
          connected={connected} lastError={lastError} lastCheckedAt={lastCheckedAt}
          mailchimpLists={mailchimpLists} googleServiceAccountEmail={googleServiceAccountEmail}
          fetcher={fetcher}
        />
      )}
    </SettingsPage>
  );
}
