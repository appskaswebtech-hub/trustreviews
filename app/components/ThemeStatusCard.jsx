// app/components/ThemeStatusCard.jsx
// Dashboard card (Built for Shopify 4.2.3): every time the merchant opens the
// app they can see whether the Trust Reviews app embed is on and which widget
// blocks are in their live theme. Reads /app/theme-status after the page has
// loaded. Polaris web components (dashboard design, December 2026).
import { useEffect, useState } from "react";
import { useFetcher, useNavigate } from "react-router";
import { editorTemplateFor, editorTargetFor } from "../utils/widgetCatalog";

const Line = ({ align = "center", children }) => (
  <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems={align}>{children}</s-grid>
);

function embedUrl(shop, apiKey, handle) {
  return `https://${shop}/admin/themes/current/editor?context=apps&activateAppId=${encodeURIComponent(apiKey)}/${encodeURIComponent(handle)}`;
}
function blockUrl(shop, apiKey, handle) {
  return `https://${shop}/admin/themes/current/editor?template=${editorTemplateFor(handle)}` +
    `&addAppBlockId=${encodeURIComponent(apiKey)}/${encodeURIComponent(handle)}&target=${editorTargetFor(handle)}`;
}

// Same call the Widgets page makes before opening the Theme Editor: marks this
// widget as the one just added, so a new shared "Reviews Showcase" block
// (Saved widget = Auto) shows it instead of whichever widget was added last.
function recordInstall(widgetKey) {
  const fd = new FormData();
  fd.set("widgetKey", widgetKey);
  fetch("/app/widgets", { method: "POST", body: fd, keepalive: true }).catch(() => {});
}

export default function ThemeStatusCard() {
  // Shared key: the dashboard setup guide reads the same result.
  const fetcher = useFetcher({ key: "theme-status" });
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  useEffect(() => { fetcher.load("/app/theme-status"); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const d = fetcher.data;
  const loading = fetcher.state === "loading" && !d;
  const checking = fetcher.state !== "idle";
  const widgets = d?.widgets || [];
  const active = widgets.filter((w) => w.active);
  const inactive = widgets.filter((w) => !w.active);

  return (
    <s-section accessibilityLabel="Store setup">
      <s-stack gap="base">
        <Line>
          <s-stack>
            <s-heading>Store setup</s-heading>
            <s-text color="subdued">What is switched on in your live theme right now.</s-text>
          </s-stack>
          <s-button icon="refresh" loading={checking ? "" : undefined} onClick={() => fetcher.load("/app/theme-status")}>
            Refresh status
          </s-button>
        </Line>

        {loading && <s-text color="subdued">Checking your theme…</s-text>}

        {d && !d.readable && (
          <s-text color="subdued">
            We couldn&apos;t read your theme just now. Open the Theme Editor to check your widgets, or try Refresh status.
          </s-text>
        )}

        {d?.readable && (
          <>
            <s-divider />
            <Line>
              <s-stack>
                <s-stack direction="inline" alignItems="center" gap="small-200">
                  <s-text type="strong">App embed: Trust Reviews Engine</s-text>
                  <s-badge tone={d.embedOn ? "success" : "warning"}>{d.embedOn ? "Enabled" : "Disabled"}</s-badge>
                </s-stack>
                <s-text color="subdued">
                  {d.embedOn
                    ? "Loads the review engine on every page of your store."
                    : "Turn this on so reviews, ratings and custom snippets work across your whole store."}
                </s-text>
              </s-stack>
              <s-button variant={d.embedOn ? undefined : "primary"} href={embedUrl(d.shop, d.apiKey, "app-embed")} target="_top">
                {d.embedOn ? "Open theme editor" : "Turn on in theme editor"}
              </s-button>
            </Line>
            <s-divider />
            <Line align="start">
              <s-stack gap="small-200">
                <s-text type="strong">Widgets in your theme: {active.length} of {widgets.length} active</s-text>
                {active.length > 0 ? (
                  <s-stack direction="inline" alignItems="center" gap="small-200">
                    {active.map((w) => <s-badge key={w.key} tone="success">{w.title}</s-badge>)}
                  </s-stack>
                ) : (
                  <s-text color="subdued">No widgets are on your store yet. Add one from Manage widgets.</s-text>
                )}
              </s-stack>
              <s-button onClick={() => navigate("/app/widgets")}>Manage widgets</s-button>
            </Line>
            {inactive.length > 0 && (
              <s-stack direction="inline" alignItems="center">
                <s-button variant="tertiary" icon={open ? "chevron-up" : "chevron-down"} onClick={() => setOpen((v) => !v)}>
                  Not added yet ({inactive.length})
                </s-button>
              </s-stack>
            )}
            {open && (
              <s-grid gridTemplateColumns="repeat(auto-fill, minmax(300px, 1fr))" gap="small-200 large">
                {inactive.map((w) => (
                  <Line key={w.key}>
                    <s-text>{w.title}</s-text>
                    {!w.handle ? (
                      <s-button onClick={() => navigate(w.href)}>Set up</s-button>
                    ) : (
                      <s-button
                        href={w.embed ? embedUrl(d.shop, d.apiKey, w.handle) : blockUrl(d.shop, d.apiKey, w.handle)}
                        target="_top"
                        onClick={() => recordInstall(w.key)}
                      >
                        {w.embed ? "Turn on" : "Add to theme"}
                      </s-button>
                    )}
                  </Line>
                ))}
              </s-grid>
            )}
          </>
        )}
      </s-stack>
    </s-section>
  );
}
