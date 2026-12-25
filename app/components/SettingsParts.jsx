// app/components/SettingsParts.jsx
// Shared Polaris pieces for every settings page. The left menu, the
// "Settings" heading and the help link come from SettingsLayout (app.jsx wraps
// every settings route in it); a page renders <SettingsPage> with its cards.
import { useEffect, useState } from "react";
import { notify } from "../utils/dialogs";

export const row = { direction: "inline", alignItems: "center" };
export const Sub = ({ children }) => <s-text color="subdued">{children}</s-text>;
export const Strong = ({ children }) => <s-text type="strong">{children}</s-text>;
export const Advanced = () => <s-badge tone="info" icon="star-filled">Advanced</s-badge>;
export const Mono = ({ children }) => (
  <code style={{ background: "#f1f1f1", borderRadius: 4, padding: "1px 5px", fontSize: 12, overflowWrap: "anywhere" }}>{children}</code>
);
export const flag = (v) => (v ? "" : undefined);

/** advanced: shows the plan badge. back: { label, onClick } for a page inside a page. */
export function SettingsPage({ title, intro, advanced, badge, back, children }) {
  return (
    <s-stack gap="base">
      <s-stack gap="small-300">
        {back && <s-stack {...row}><s-button variant="tertiary" icon="arrow-left" onClick={back.onClick}>{back.label}</s-button></s-stack>}
        <s-stack {...row} gap="small-200">
          <h2 style={{ margin: 0, fontSize: 20, lineHeight: "28px", fontWeight: 650 }}>{title}</h2>
          {advanced && <Advanced />}
          {badge}
        </s-stack>
        {intro && <Sub>{intro}</Sub>}
      </s-stack>
      {children}
    </s-stack>
  );
}

export function Card({ title, note, action, children }) {
  return (
    <s-section accessibilityLabel={typeof title === "string" ? title : undefined}>
      <s-stack gap="base">
        {title && (
          <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="start">
            <s-stack gap="small-400"><s-heading>{title}</s-heading>{note && <Sub>{note}</Sub>}</s-stack>
            {action || <span />}
          </s-grid>
        )}
        {children}
      </s-stack>
    </s-section>
  );
}

/** items: [{ title, body, done }] or plain strings */
export function Steps({ items }) {
  return (
    <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 14 }}>
      {items.map((item, i) => {
        const step = typeof item === "string" || !item.body ? { body: item.title || item, done: item.done } : item;
        return (
          <li key={i} style={{ display: "grid", gridTemplateColumns: "24px 1fr", gap: 12 }}>
            <span style={{ width: 24, height: 24, borderRadius: 24, display: "grid", placeItems: "center", fontSize: 12, fontWeight: 650, background: step.done ? "#cdfee1" : "#ebebeb", color: step.done ? "#0c5132" : "#303030" }}>{step.done ? "✓" : i + 1}</span>
            <div style={{ paddingTop: 2, minWidth: 0 }}><s-stack gap="small-300">{step.title && <Strong>{step.title}</Strong>}{typeof step.body === "string" ? <s-text>{step.body}</s-text> : step.body}</s-stack></div>
          </li>
        );
      })}
    </ol>
  );
}

export async function copyText(text, done = "Copied") {
  try {
    await navigator.clipboard.writeText(text);
    notify(done);
    return true;
  } catch {
    notify("Couldn't copy. Select the text and copy it instead.", { isError: true });
    return false;
  }
}

export function Code({ children, copy = true }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <div style={{ display: "flex", gap: 12, alignItems: "flex-start", background: "#f7f7f7", border: "1px solid #ebebeb", borderRadius: 8, padding: "8px 8px 8px 12px" }}>
      <pre style={{ flex: 1, minWidth: 0, margin: 0, padding: "4px 0", fontSize: 12, lineHeight: "18px", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{children}</pre>
      {copy && <s-button icon={copied ? "check" : "clipboard"} onClick={() => copyText(String(children)).then((ok) => ok && setCopied(true))}>{copied ? "Copied" : "Copy"}</s-button>}
    </div>
  );
}

/** Grey box for "nothing here yet". */
export function Empty({ title, children }) {
  return (
    <s-box background="subdued" borderRadius="base" padding="large">
      <s-stack alignItems="center" gap="small-300">{title && <Strong>{title}</Strong>}{children && <Sub>{children}</Sub>}</s-stack>
    </s-box>
  );
}

/** Integration logo in a small white tile (first letter when there is no logo). */
export function ProviderLogo({ provider, size = 40 }) {
  return (
    <span style={{ width: size, height: size, flex: "none", borderRadius: 10, border: "1px solid #ebebeb", display: "grid", placeItems: "center", overflow: "hidden", fontWeight: 650, background: "#fff" }}>
      {provider.logo ? <img src={provider.logo} alt="" width={size * 0.6} height={size * 0.6} style={{ objectFit: "contain" }} /> : provider.label.charAt(0).toUpperCase()}
    </span>
  );
}
