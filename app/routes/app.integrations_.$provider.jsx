// app/routes/app.integrations_.$provider.jsx
import { useEffect, useRef, useState } from "react";
import { useLoaderData, useFetcher, redirect } from "react-router";
import BackLink from "../components/BackLink";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { PROVIDER_META, GOOGLE_PROVIDER_KEYS } from "../utils/providers";
import { APP_SETTINGS, isSettingOn } from "../utils/appSettings.server";
import { TESTERS, getMailchimpLists } from "../utils/integrations.server";
import { syncAllApprovedReviews } from "../utils/google-merchant.server";
import { generateFeedToken, buildFeedUrl } from "../utils/google-feed.server";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import AdvancedPaywall from "../components/AdvancedPaywall";
import { BRAND } from "../utils/brand";
import { confirmDialog, notify } from "../utils/dialogs";
import ResultBanner from "../components/ResultBanner";
import { useActionFeedback } from "../utils/useActionFeedback";
import SaveBar from "../components/SaveBar";
import LocalDate from "../components/LocalDate";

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

  const isPro = await hasAdvancedAccess(session.shop);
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

  const isPro = await hasAdvancedAccess(session.shop);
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
    if (meta.requiresListId && !listId) return { ok: false, message: `Enter your ${meta.listIdLabel || "value"}.` };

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

const C = {
  bg: "#F1F1F1", surface: "#ffffff", border: "#e5e4ec",
  text: BRAND.navy, muted: "#5C5F62", accent: BRAND.blue,
  green: "#1f7a4d", greenLt: "#e7f4ec",
  red: "#a5423b", redLt: "#f7eae8",
  teal: "#0f766e", tealLt: "#e3f3f0",
  onAccent: BRAND.onBlue, accentText: BRAND.blueText,
};

function StatusDot({ connected }) {
  return <span style={{ width: 8, height: 8, borderRadius: "50%", flexShrink: 0, background: connected ? C.green : C.muted, display: "inline-block" }}  className="tr-app-routes-app-integrations-provider-span-1"/>;
}

// Two columns on wide screens (settings left, help right); stacks on narrow ones.
const GRID = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 20, alignItems: "start", maxWidth: 1120 };
const CARD = { background: C.surface, borderRadius: 14, border: `1px solid ${C.border}`, padding: 20 };

function SetupGuide({ provider }) {
  if (!provider.guide) return null;
  return (
    <div style={CARD}>
      <strong style={{ fontSize: 14, color: C.text, display: "block", marginBottom: 14 }}>How to set up {provider.label}</strong>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {provider.guide.steps.map((step, i) => (
          <div key={i} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
            <span style={{
              flexShrink: 0, width: 24, height: 24, borderRadius: "50%",
              background: C.text, color: "#fff", display: "flex", alignItems: "center",
              justifyContent: "center", fontSize: 12, fontWeight: 600,
            }}>{i + 1}</span>
            <span style={{ fontSize: 12.5, color: C.muted, lineHeight: 1.6, paddingTop: 2 }}>{step}</span>
          </div>
        ))}
      </div>
      {provider.guide.notes?.map((note, i) => (
        <p key={i} style={{ fontSize: 11.5, color: C.muted, margin: "14px 0 0", paddingTop: i === 0 ? 12 : 0, borderTop: i === 0 ? `1px solid ${C.border}` : "none", wordBreak: "break-word" }}>{note}</p>
      ))}
    </div>
  );
}

/* ── Shopify Flow page ── */
function FlowPage({ provider, connected, lastCheckedAt, fetcher, shop, adminBase }) {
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
    <div style={GRID} className="tr-app-routes-app-integrations-provider-div-2">
      <div>
      {/* Status + enable/disable */}
      <div style={{ background: C.surface, borderRadius: 14, border: `1px solid ${C.border}`, padding: 20, marginBottom: 16 }} className="tr-app-routes-app-integrations-provider-div-3">
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }} className="tr-app-routes-app-integrations-provider-div-4">
          <StatusDot connected={connected} />
          <strong style={{ fontSize: 14 }} className="tr-app-routes-app-integrations-provider-strong-5">{connected ? "Triggers enabled" : "Triggers disabled"}</strong>
          {lastCheckedAt && <span style={{ fontSize: 12, color: C.muted }} className="tr-app-routes-app-integrations-provider-span-6">· since <LocalDate value={lastCheckedAt} /></span>}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }} className="tr-app-routes-app-integrations-provider-div-7">
          {connected ? (
            <button onClick={() => submit("disable")} disabled={busy}
              style={{ border: "1px solid #8A8A8A", borderRadius: 8, padding: "8px 16px", fontSize: 13, fontWeight: 600, background: "#fff", color: C.red, cursor: "pointer" }} className="tr-app-routes-app-integrations-provider-button-8">
              Disable Flow Triggers
            </button>
          ) : (
            <button onClick={() => submit("enable")} disabled={busy}
              style={{ border: "none", borderRadius: 8, padding: "8px 18px", fontSize: 13, fontWeight: 600, background: C.accent, color: C.onAccent, cursor: "pointer" }} className="tr-app-routes-app-integrations-provider-button-9">
              Enable Flow Triggers
            </button>
          )}
        </div>
        <ResultBanner ok={result?.ok} message={result?.message} okTitle="Connected" failedTitle="Connection problem" />
      </div>

      {/* Available triggers + Test buttons */}
      <h3 style={{ fontSize: 14, fontWeight: 600, color: C.text, margin: "0 0 10px" }} className="tr-app-routes-app-integrations-provider-h3-11">Available Triggers</h3>
      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 20 }} className="tr-app-routes-app-integrations-provider-div-12">
        {provider.triggers.map((t) => {
          const isTesting = pendingAction === "test_trigger" && pendingHandle === t.handle;
          return (
            <div key={t.handle} style={{ background: C.surface, borderRadius: 12, border: `1px solid ${C.border}`, padding: "14px 16px" }} className="tr-app-routes-app-integrations-provider-div-13">
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }} className="tr-app-routes-app-integrations-provider-div-14">
                <div style={{ flex: "1 1 200px", minWidth: 0 }} className="tr-app-routes-app-integrations-provider-div-15">
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }} className="tr-app-routes-app-integrations-provider-div-16">
                    <span style={{ fontSize: 11, fontWeight: 600, background: C.tealLt, color: C.teal, borderRadius: 20, padding: "2px 8px", whiteSpace: "nowrap" }} className="tr-app-routes-app-integrations-provider-span-17">{t.handle}</span>
                    <strong style={{ fontSize: 13 }} className="tr-app-routes-app-integrations-provider-strong-18">{t.label}</strong>
                  </div>
                  <p style={{ fontSize: 12.5, color: C.muted, margin: 0 }} className="tr-app-routes-app-integrations-provider-p-19">{t.description}</p>
                </div>
                <button
                  onClick={() => submit("test_trigger", { handle: t.handle })}
                  disabled={busy || !connected}
                  title={connected ? "Fire a test event to verify the trigger works" : "Enable triggers first"}
                  style={{
                    flexShrink: 0, border: `1px solid ${C.teal}`, borderRadius: 8,
                    padding: "6px 13px", fontSize: 12, fontWeight: 600,
                    background: connected ? C.tealLt : "#f3f4f6",
                    color: connected ? C.teal : C.muted,
                    cursor: connected ? "pointer" : "default", whiteSpace: "nowrap",
                  }}
                 className="tr-app-routes-app-integrations-provider-button-20">
                  {isTesting ? "Sending…" : "▶ Send Test"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Open Flow button */}
      <div style={{ marginBottom: 20 }} className="tr-app-routes-app-integrations-provider-div-21">
        <a
          href={`${adminBase}/apps/flow`}
          target="_blank" rel="noreferrer"
          style={{
            display: "inline-flex", alignItems: "center", gap: 8,
            padding: "10px 20px", borderRadius: 10, fontSize: 13, fontWeight: 600,
            background: C.accent, color: C.onAccent, textDecoration: "none",
            boxShadow: "0 2px 8px rgba(81,69,229,.25)",
          }}
         className="tr-app-routes-app-integrations-provider-a-22">
          Open Shopify Flow ↗
        </a>
        <p style={{ fontSize: 12, color: C.muted, margin: "8px 0 0" }} className="tr-app-routes-app-integrations-provider-p-23">
          Flow is installed — click above to open it, then follow the setup steps.
        </p>
      </div>

      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Step-by-step inside Flow */}
      <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 12, padding: "18px 20px" }} className="tr-app-routes-app-integrations-provider-div-24">
        <strong style={{ fontSize: 13, color: "#1e40af" }} className="tr-app-routes-app-integrations-provider-strong-25">How to create a workflow in Flow</strong>
        <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 12 }} className="tr-app-routes-app-integrations-provider-div-26">
          {[
            { step: "1", text: 'Click "Create workflow" button (top-right inside Flow).' },
            { step: "2", text: 'Click "Select a trigger" → search for "Trust Reviews" → choose Review Submitted or Review Approved.' },
            { step: "3", text: 'Click the "+" button → choose an action: Send email (Shopify Email), Add Klaviyo event, Add Mailchimp tag, etc.' },
            { step: "4", text: 'Click "Turn on workflow" — it will now fire automatically on every review.' },
          ].map(({ step, text }) => (
            <div key={step} style={{ display: "flex", gap: 12, alignItems: "flex-start" }} className="tr-app-routes-app-integrations-provider-div-27">
              <span style={{
                flexShrink: 0, width: 26, height: 26, borderRadius: "50%",
                background: "#1e40af", color: "#fff",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 12, fontWeight: 600,
              }} className="tr-app-routes-app-integrations-provider-span-28">{step}</span>
              <span style={{ fontSize: 12.5, color: "#1e3a8a", lineHeight: 1.6, paddingTop: 3 }} className="tr-app-routes-app-integrations-provider-span-29">{text}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Verify via test */}
      <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 12, padding: "16px 18px" }} className="tr-app-routes-app-integrations-provider-div-30">
        <strong style={{ fontSize: 13, color: "#166534" }} className="tr-app-routes-app-integrations-provider-strong-31">Verify it's working</strong>
        <ol style={{ fontSize: 12.5, color: "#14532d", paddingLeft: 18, margin: "8px 0 0", lineHeight: 1.9 }} className="tr-app-routes-app-integrations-provider-ol-32">
          <li className="tr-app-routes-app-integrations-provider-li-33">Create and turn on a workflow in Flow (steps above).</li>
          <li className="tr-app-routes-app-integrations-provider-li-34">Come back here and click <strong className="tr-app-routes-app-integrations-provider-strong-35">▶ Send Test</strong> on a trigger.</li>
          <li className="tr-app-routes-app-integrations-provider-li-36">Go back to Flow → open your workflow → click <strong className="tr-app-routes-app-integrations-provider-strong-37">"Recent runs"</strong> in the left sidebar.</li>
          <li className="tr-app-routes-app-integrations-provider-li-38">You'll see a run with <code style={{ background:"#dcfce7", padding:"1px 4px", borderRadius:3 }} className="tr-app-routes-app-integrations-provider-code-39">test@example.com</code> — confirming the trigger fired correctly.</li>
        </ol>
      </div>

      {/* How to build */}
      <div style={{ background: "#fffbeb", border: "1px solid #fcd34d", borderRadius: 12, padding: "16px 18px" }} className="tr-app-routes-app-integrations-provider-div-40">
        <strong style={{ fontSize: 13, color: "#92400e" }} className="tr-app-routes-app-integrations-provider-strong-41">How to build a Flow automation</strong>
        <ol style={{ fontSize: 12.5, color: "#78350f", paddingLeft: 18, margin: "8px 0 0", lineHeight: 1.9 }} className="tr-app-routes-app-integrations-provider-ol-42">
          <li className="tr-app-routes-app-integrations-provider-li-43">In Shopify admin → <strong className="tr-app-routes-app-integrations-provider-strong-44">Marketing → Automations → Create automation</strong>.</li>
          <li className="tr-app-routes-app-integrations-provider-li-45">Choose <strong className="tr-app-routes-app-integrations-provider-strong-46">Browse templates</strong> or start from scratch.</li>
          <li className="tr-app-routes-app-integrations-provider-li-47">Set the trigger to <strong className="tr-app-routes-app-integrations-provider-strong-48">Trust Reviews — Review Submitted</strong> (or Review Approved).</li>
          <li className="tr-app-routes-app-integrations-provider-li-49">Add an action: <em className="tr-app-routes-app-integrations-provider-em-50">Send email via Shopify Email</em>, <em className="tr-app-routes-app-integrations-provider-em-51">Add Klaviyo event</em>, <em className="tr-app-routes-app-integrations-provider-em-52">Add Mailchimp tag</em>, etc.</li>
          <li className="tr-app-routes-app-integrations-provider-li-53">Turn on the automation. It fires automatically on every new review.</li>
        </ol>
      </div>
      </div>
    </div>
  );
}

/* ── Google Reviews Feed page ── */
function FeedPage({ provider, feedUrl, connected, fetcher }) {
  const [copied, setCopied] = useState(false);
  const busy = fetcher.state !== "idle";
  const result = fetcher.data;
  const submit = (actionType) => fetcher.submit({ actionType }, { method: "post" });
  const copy = async () => {
    try { await navigator.clipboard.writeText(feedUrl); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ }
  };
  const btn = { borderRadius: 8, padding: "8px 16px", fontSize: 13, fontWeight: 600, cursor: busy ? "default" : "pointer" };

  return (
    <div style={GRID}>
    <div style={CARD}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
        <StatusDot connected={connected} />
        <strong style={{ fontSize: 13 }}>{connected ? "Feed link active" : "No feed link yet"}</strong>
      </div>

      {feedUrl ? (
        <>
          <label style={{ fontSize: 12, fontWeight: 600, color: C.text, display: "block", marginBottom: 6 }}>Feed URL</label>
          <input readOnly value={feedUrl} onFocus={(e) => e.target.select()}
            style={{ width: "100%", border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 10px", fontSize: 12, marginBottom: 10, boxSizing: "border-box" }} />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button onClick={copy} style={{ ...btn, border: "none", background: C.accent, color: C.onAccent }}>{copied ? "Copied ✓" : "Copy URL"}</button>
            <a href={feedUrl} target="_blank" rel="noreferrer" style={{ ...btn, border: `1px solid ${C.border}`, background: "#fff", color: C.text, textDecoration: "none" }}>Preview feed ↗</a>
            <button onClick={async () => { if (await confirmDialog("The current link will stop working.", { title: "Regenerate link?", confirmLabel: "Regenerate", destructive: true })) submit("regenerate"); }} disabled={busy}
              style={{ ...btn, border: `1px solid ${C.border}`, background: "#fff", color: C.text }}>Regenerate</button>
            <button onClick={async () => { if (await confirmDialog("The feed link will stop working.", { title: "Remove the feed link?", confirmLabel: "Remove", destructive: true })) submit("disconnect"); }} disabled={busy}
              style={{ ...btn, border: `1px solid ${C.border}`, background: "#fff", color: C.red, marginLeft: "auto" }}>Disconnect</button>
          </div>
        </>
      ) : (
        <button onClick={() => submit("create")} disabled={busy}
          style={{ ...btn, border: "none", background: C.accent, color: C.onAccent }}>{busy ? "Creating…" : "Create feed link"}</button>
      )}

      <ResultBanner ok={result?.ok} message={result?.message} okTitle="Connected" failedTitle="Connection problem" />
    </div>
    <SetupGuide provider={provider} />
    </div>
  );
}

/* ── Klaviyo / Mailchimp page ── */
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

  return (
    <div style={GRID}>
    <div style={CARD} className="tr-app-routes-app-integrations-provider-div-54">
      <SaveBar id="integration-save-bar" dirty={dirty} saving={busy && pendingAction === "save"} onSave={() => (apiKey.trim() ? submit("save") : notify("Enter your API key to save these changes.", { isError: true }))} onDiscard={discard} saveLabel="Save" discardLabel="Discard" />
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }} className="tr-app-routes-app-integrations-provider-div-55">
        <StatusDot connected={connected} />
        <strong style={{ fontSize: 13 }} className="tr-app-routes-app-integrations-provider-strong-56">{connected ? "Connected" : "Not connected"}</strong>
        {lastCheckedAt && <span style={{ fontSize: 12, color: C.muted }} className="tr-app-routes-app-integrations-provider-span-57">· last checked <LocalDate value={lastCheckedAt} /></span>}
      </div>

      {/* Azure Translator: where to get a key/region, and a link to pricing */}
      {providerKey === "azure_translator" && (
        <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 10, padding: "12px 14px", marginBottom: 16 }} className="tr-app-routes-app-integrations-provider-div-58">
          <strong style={{ fontSize: 12, color: "#1e40af", display: "block", marginBottom: 4 }} className="tr-app-routes-app-integrations-provider-strong-59">Step 1 — create a Translator resource in Azure</strong>
          <p style={{ fontSize: 11.5, color: "#1e3a8a", margin: "0 0 8px", lineHeight: 1.6 }} className="tr-app-routes-app-integrations-provider-p-60">
            Azure Portal → Create a resource → "Translator" → deploy it, then open Keys and Endpoint to copy KEY 1 and the Region below. Azure bills per character translated (a free tier is included).
          </p>
          <a href={provider.pricingUrl} target="_blank" rel="noreferrer" style={{ fontSize: 11.5, color: "#1e40af", fontWeight: 600 }} className="tr-app-routes-app-integrations-provider-a-61">
            View Azure Translator pricing ↗
          </a>
        </div>
      )}

      {/* Google Merchant: service account email to add as a Merchant Center user */}
      {providerKey === "google_merchant" && (
        <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 10, padding: "12px 14px", marginBottom: 16 }} className="tr-app-routes-app-integrations-provider-div-62">
          <strong style={{ fontSize: 12, color: "#1e40af", display: "block", marginBottom: 4 }} className="tr-app-routes-app-integrations-provider-strong-63">Step 1 — add this account as a Merchant Center user</strong>
          <code style={{ fontSize: 12.5, color: "#1e3a8a", background: "#dbeafe", padding: "3px 8px", borderRadius: 6, display: "inline-block", wordBreak: "break-all" }} className="tr-app-routes-app-integrations-provider-code-64">
            {googleServiceAccountEmail || "Not configured yet — set GOOGLE_MERCHANT_SERVICE_ACCOUNT_EMAIL"}
          </code>
          <p style={{ fontSize: 11.5, color: "#1e3a8a", margin: "6px 0 0" }} className="tr-app-routes-app-integrations-provider-p-65">
            Merchant Center → Settings → Account access → Add user → paste the email above with Standard access.
          </p>
        </div>
      )}

      {/* API key */}
      <label style={{ fontSize: 12, fontWeight: 600, color: C.text, display: "block", marginBottom: 6 }} className="tr-app-routes-app-integrations-provider-label-66">
        {provider.keyLabel || "API Key"}
      </label>
      <input
        type={providerKey === "google_merchant" ? "text" : "password"} value={apiKey} onChange={(e) => setApiKey(e.target.value)}
        placeholder={hasKey ? maskedKey : provider.keyPlaceholder}
        style={{ width: "100%", border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 10px", fontSize: 13, marginBottom: 4, boxSizing: "border-box" }}
       className="tr-app-routes-app-integrations-provider-input-67"/>
      <p style={{ fontSize: 11.5, color: C.muted, margin: "0 0 14px" }} className="tr-app-routes-app-integrations-provider-p-68">{provider.keyHelp}</p>

      {/* Mailchimp: Audience ID */}
      {provider.requiresListId && (
        <>
          <label style={{ fontSize: 12, fontWeight: 600, color: C.text, display: "block", marginBottom: 6 }} className="tr-app-routes-app-integrations-provider-label-69">
            {provider.listIdLabel}
          </label>
          {mailchimpLists.length > 0 ? (
            <select value={listId} onChange={(e) => setListId(e.target.value)}
              style={{ width: "100%", border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 10px", fontSize: 13, marginBottom: 4, boxSizing: "border-box", background: "#fff" }} className="tr-app-routes-app-integrations-provider-select-70">
              <option value="" className="tr-app-routes-app-integrations-provider-option-71">— choose an audience —</option>
              {mailchimpLists.map((l) => <option key={l.id} value={l.id} className="tr-app-routes-app-integrations-provider-option-72">{l.name} ({l.id})</option>)}
            </select>
          ) : (
            <input
              type="text" value={listId} onChange={(e) => setListId(e.target.value)}
              placeholder={provider.listIdPlaceholder}
              style={{ width: "100%", border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 10px", fontSize: 13, marginBottom: 4, boxSizing: "border-box" }}
             className="tr-app-routes-app-integrations-provider-input-73"/>
          )}
          <p style={{ fontSize: 11.5, color: C.muted, margin: "0 0 14px" }} className="tr-app-routes-app-integrations-provider-p-74">{provider.listIdHelp}</p>
        </>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }} className="tr-app-routes-app-integrations-provider-div-75">
        <button onClick={() => submit("test")} disabled={busy || !hasKey}
          style={{ border: "1px solid #8A8A8A", borderRadius: 8, padding: "8px 16px", fontSize: 13, fontWeight: 600, cursor: busy || !hasKey ? "default" : "pointer", background: "#fff", color: C.text, opacity: !hasKey ? 0.5 : 1 }} className="tr-app-routes-app-integrations-provider-button-77">
          {busy && pendingAction === "test" ? "Testing…" : "Test Connection"}
        </button>
        {providerKey === "google_merchant" && connected && (
          <button onClick={() => submit("sync_all")} disabled={busy}
            style={{ border: `1px solid ${C.accent}`, borderRadius: 8, padding: "8px 16px", fontSize: 13, fontWeight: 600, cursor: busy ? "default" : "pointer", background: "#fff", color: C.accentText }} className="tr-app-routes-app-integrations-provider-button-78">
            {busy && pendingAction === "sync_all" ? "Syncing…" : "Sync existing approved reviews now"}
          </button>
        )}
        {connected && (
          <button onClick={async () => { if (await confirmDialog("This integration will be disconnected.", { title: "Remove integration?", confirmLabel: "Remove", destructive: true })) submit("disconnect"); }} disabled={busy}
            style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer", background: "#fff", color: C.red, marginLeft: "auto" }} className="tr-app-routes-app-integrations-provider-button-79">
            Disconnect
          </button>
        )}
      </div>

      <ResultBanner ok={result?.ok} message={result?.message} okTitle="Connected" failedTitle="Connection problem" />
      {!result && lastError && <ResultBanner ok={false} message={`Last check failed: ${lastError}`} failedTitle="Connection problem" />}

    </div>

    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <SetupGuide provider={provider} />

      {/* Events that fire / what gets translated */}
      <div style={{ ...CARD, background: "#f8f9fc" }} className="tr-app-routes-app-integrations-provider-div-82">
        {providerKey === "azure_translator" ? (
          <>
            <strong style={{ fontSize: 12, color: C.text, display: "block", marginBottom: 8 }} className="tr-app-routes-app-integrations-provider-strong-83">What gets translated</strong>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: C.muted, lineHeight: 1.7 }} className="tr-app-routes-app-integrations-provider-ul-84">
              <li className="tr-app-routes-app-integrations-provider-li-85">Review title and comment text, shown to each shopper in their storefront language</li>
              <li className="tr-app-routes-app-integrations-provider-li-86">Your store reply to a review</li>
              <li className="tr-app-routes-app-integrations-provider-li-87">Questions &amp; Answers content</li>
            </ul>
            <p style={{ fontSize: 11.5, color: C.muted, margin: "10px 0 0" }} className="tr-app-routes-app-integrations-provider-p-88">
              Only the customer-facing display changes — the original text saved in your dashboard is never modified. Each piece of text is translated once per language and cached, so editing a review or reply is the only thing that re-triggers a translation.
            </p>
          </>
        ) : (
          <>
            <strong style={{ fontSize: 12, color: C.text, display: "block", marginBottom: 8 }} className="tr-app-routes-app-integrations-provider-strong-89">Events sent to {provider.label}</strong>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: C.muted, lineHeight: 1.7 }} className="tr-app-routes-app-integrations-provider-ul-90">
              <li className="tr-app-routes-app-integrations-provider-li-91"><strong className="tr-app-routes-app-integrations-provider-strong-92">Review Submitted</strong> — fires when a customer submits a new review</li>
              <li className="tr-app-routes-app-integrations-provider-li-93"><strong className="tr-app-routes-app-integrations-provider-strong-94">Review Approved</strong> — fires when you approve a review in the dashboard</li>
            </ul>
          </>
        )}
      </div>
    </div>
    </div>
  );
}

export default function IntegrationSettingsPage() {
  const { providerKey, provider, isPro, shop, adminBase, hasKey, maskedKey, listId, connected, lastError, lastCheckedAt, mailchimpLists, googleServiceAccountEmail, feedUrl } = useLoaderData();
  const fetcher = useFetcher();
  // Success -> toast. Failures already show as the red banner on the page itself.
  useActionFeedback(fetcher.data, { silent: (r) => r.ok === false });

  if (!isPro) {
    return (
      <div style={{ fontFamily: "var(--app-font-family)", background: C.bg, minHeight: "100vh", padding: 28 }} className="tr-app-routes-app-integrations-provider-div-95">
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
      </div>
    );
  }

  return (
    <div style={{ fontFamily: "var(--app-font-family)", background: C.bg, minHeight: "100vh", padding: 28 }} className="tr-app-routes-app-integrations-provider-div-96">
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }} className="tr-app-routes-app-integrations-provider-div-97">
        <BackLink to="/app/integrations" label="Back to integrations" />
        <div style={{
          width: 40, height: 40, borderRadius: 10, background: provider.bg || "#eaf0ff",
          color: C.accentText, display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 15, fontWeight: 600,
        }} className="tr-app-routes-app-integrations-provider-div-98">
          {provider.logo
            ? <img src={provider.logo} alt={provider.label} width={24} height={24} style={{ objectFit: "contain" }} />
            : provider.label.charAt(0).toUpperCase()}
        </div>
        <h1 style={{ fontSize: 24, fontWeight: 600, color: C.text, margin: 0 }} className="tr-app-routes-app-integrations-provider-h1-99">{provider.label}</h1>
        {connected && (
          <span style={{ fontSize: 11, fontWeight: 600, background: C.greenLt, color: C.green, borderRadius: 20, padding: "3px 10px" }} className="tr-app-routes-app-integrations-provider-span-100">✓ Connected</span>
        )}
      </div>
      <p style={{ fontSize: 13, color: C.muted, margin: "0 0 20px 44px" }} className="tr-app-routes-app-integrations-provider-p-101">{provider.description}</p>

      {providerKey === "shopify_flow" ? (
        <FlowPage provider={provider} connected={connected} lastCheckedAt={lastCheckedAt} fetcher={fetcher} shop={shop} adminBase={adminBase} />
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
    </div>
  );
}
