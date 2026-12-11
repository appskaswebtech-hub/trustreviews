// app/components/ThemeStatusCard.jsx
// Dashboard card (Built for Shopify 4.2.3): every time the merchant opens the
// app they can see whether the Trust Reviews app embed is on and which widget
// blocks are in their live theme. Reads /app/theme-status after the page has
// loaded, in a fixed-height card so nothing jumps when the answer arrives.
import { useEffect } from "react";
import { Link, useFetcher } from "react-router";
import { editorTemplateFor, editorTargetFor } from "../utils/widgetCatalog";
import { BRAND } from "../utils/brand";

const T = {
  text: BRAND.navy, muted: "#5C5F62", border: "#E4E7EC",
  on: "#1f7a4d", onBg: "#E7F4EC", off: "#8A5A00", offBg: "#FEF3DC",
};

function embedUrl(shop, apiKey, handle) {
  return `https://${shop}/admin/themes/current/editor?context=apps&activateAppId=${encodeURIComponent(apiKey)}/${encodeURIComponent(handle)}`;
}
function blockUrl(shop, apiKey, handle) {
  return `https://${shop}/admin/themes/current/editor?template=${editorTemplateFor(handle)}` +
    `&addAppBlockId=${encodeURIComponent(apiKey)}/${encodeURIComponent(handle)}&target=${editorTargetFor(handle)}`;
}

function Badge({ on, children }) {
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 6, borderRadius: 20, padding: "3px 10px",
      fontSize: 12.5, fontWeight: 600, whiteSpace: "nowrap",
      background: on ? T.onBg : T.offBg, color: on ? T.on : T.off,
    }}>
      <span aria-hidden="true">{on ? "●" : "○"}</span>{children}
    </span>
  );
}

// Same call the Widgets page makes before opening the Theme Editor: marks this
// widget as the one just added, so a new shared "Reviews Showcase" block
// (Saved widget = Auto) shows it instead of whichever widget was added last.
function recordInstall(widgetKey) {
  const fd = new FormData();
  fd.set("widgetKey", widgetKey);
  fetch("/app/widgets", { method: "POST", body: fd, keepalive: true }).catch(() => {});
}

const btn = {
  minHeight: 36, padding: "0 14px", borderRadius: 8, fontSize: 14, fontWeight: 600, fontFamily: "inherit",
  display: "inline-flex", alignItems: "center", textDecoration: "none", cursor: "pointer",
};
const primary = { ...btn, border: "none", background: BRAND.blue, color: BRAND.onBlue };
const secondary = { ...btn, border: "1px solid #8A8A8A", background: "#fff", color: T.text };

export default function ThemeStatusCard() {
  const fetcher = useFetcher();
  useEffect(() => { fetcher.load("/app/theme-status"); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const d = fetcher.data;
  const loading = fetcher.state === "loading" && !d;
  const widgets = d?.widgets || [];
  const active = widgets.filter((w) => w.active);
  const inactive = widgets.filter((w) => !w.active);

  return (
    <section
      aria-label="Store setup"
      style={{
        background: "#fff", border: `1px solid ${T.border}`, borderRadius: 16, padding: 24, minHeight: 168,
        boxShadow: "0 1px 2px rgba(16,24,40,.05), 0 4px 14px rgba(16,24,40,.04)", boxSizing: "border-box",
      }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: T.text }}>Store setup</h2>
          <p style={{ margin: "2px 0 0", fontSize: 14, color: T.muted }}>What is switched on in your live theme right now.</p>
        </div>
        <button type="button" style={secondary} onClick={() => fetcher.load("/app/theme-status")} disabled={fetcher.state !== "idle"}>
          {fetcher.state !== "idle" ? "Checking…" : "Refresh status"}
        </button>
      </div>

      {loading && <p style={{ margin: "18px 0 0", fontSize: 14, color: T.muted }}>Checking your theme…</p>}

      {d && !d.readable && (
        <p style={{ margin: "18px 0 0", fontSize: 14, color: T.muted }}>
          We couldn't read your theme just now. Open the Theme Editor to check your widgets, or try Refresh status.
        </p>
      )}

      {d?.readable && (
        <div style={{ marginTop: 18, display: "grid", gap: 16 }}>
          {/* App embed */}
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, paddingBottom: 16, borderBottom: `1px solid ${T.border}` }}>
            <div style={{ minWidth: 0, flex: "1 1 260px" }}>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                <strong style={{ fontSize: 15, color: T.text }}>App embed: Trust Reviews Engine</strong>
                <Badge on={d.embedOn}>{d.embedOn ? "Enabled" : "Disabled"}</Badge>
              </div>
              <p style={{ margin: "4px 0 0", fontSize: 14, color: T.muted, lineHeight: 1.5 }}>
                {d.embedOn
                  ? "Loads the review engine on every page of your store."
                  : "Turn this on so reviews, ratings and custom snippets work across your whole store."}
              </p>
            </div>
            <a href={embedUrl(d.shop, d.apiKey, "app-embed")} target="_top" style={d.embedOn ? secondary : primary}>
              {d.embedOn ? "Open Theme Editor" : "Turn on in Theme Editor"}
            </a>
          </div>

          {/* Widgets */}
          <div>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <strong style={{ fontSize: 15, color: T.text }}>
                Widgets in your theme: {active.length} of {widgets.length} active
              </strong>
              <Link to="/app/widgets" style={secondary}>Manage widgets</Link>
            </div>

            {active.length > 0 ? (
              <ul style={{ listStyle: "none", margin: "12px 0 0", padding: 0, display: "flex", flexWrap: "wrap", gap: 8 }}>
                {active.map((w) => (
                  <li key={w.key} style={{ display: "inline-flex", alignItems: "center", gap: 8, border: `1px solid ${T.border}`, borderRadius: 10, padding: "6px 10px", fontSize: 14, color: T.text }}>
                    {w.title}
                    <Badge on>Active</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p style={{ margin: "10px 0 0", fontSize: 14, color: T.muted }}>No widgets are on your store yet. Add one from Manage widgets.</p>
            )}

            {inactive.length > 0 && (
              <details style={{ marginTop: 12 }}>
                <summary style={{ cursor: "pointer", fontSize: 14, fontWeight: 600, color: T.text }}>
                  Not added yet ({inactive.length})
                </summary>
                <ul style={{ listStyle: "none", margin: "10px 0 0", padding: 0, display: "grid", gap: 8 }}>
                  {inactive.map((w) => (
                    <li key={w.key} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 14, color: T.text }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                        {w.title}
                        <Badge on={false}>Not added</Badge>
                      </span>
                      <a
                        href={w.embed ? embedUrl(d.shop, d.apiKey, w.handle) : blockUrl(d.shop, d.apiKey, w.handle)}
                        target="_top"
                        onClick={() => recordInstall(w.key)}
                        style={{ ...secondary, minHeight: 32, fontSize: 13 }}
                      >
                        {w.embed ? "Turn on" : "Add to theme"}
                      </a>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
