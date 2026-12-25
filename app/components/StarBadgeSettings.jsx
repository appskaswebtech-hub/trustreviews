import { useEffect, useState } from "react";
import { useFetcher } from "react-router";
import PolarisSelect from "./PolarisSelect";
import { PSwitch, PTextField } from "./PolarisFields";
import { Card, Code, Strong, Sub, row } from "./SettingsParts";
import { useAdminT } from "../utils/adminTranslations";
import { useActionFeedback } from "../utils/useActionFeedback";
import SaveBar from "./SaveBar";

// Star Rating Badge settings — shown as the "Settings" tab on the Custom Code
// page (app.custom-code.jsx), which also handles the save action.
export const DEFAULT_BADGE_SETTINGS = {
  starColor: "#F59E0B", starSize: 15, countColor: "#5C5F62", countFontSize: 12,
  showEmpty: false, borderRadius: 4, background: "#FFFFFF", widgetStyle: "compact",
  secondaryStat: "",
};

const STYLE_OPTIONS = [
  { label: "Compact  (★★★★☆ 4.7 - 13 reviews)",              value: "compact" },
  { label: "Card  (★★★★☆ 4.7  (13 reviews))",                value: "card"    },
  { label: "Pill  (★ 4.7 · 13 reviews)",                      value: "pill"    },
  { label: "Minimal  (★★★★☆ 4.7 (13))",                       value: "minimal" },
  { label: "Text  (★★★★★ 4.8 Stars From 4,225 Reviews | ...)", value: "text"    },
];

// ─── Star renderer ─────────────────────────────────────────────────────────────
function StarRow({ average, cfg }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 2 }} className="tr-app-routes-app-widget-settings-span-1">
      {Array.from({ length: 5 }, (_, i) => {
        const filled = average >= i + 1;
        const half = !filled && average >= i + 0.5;
        return (
          <span key={i} style={{ color: filled || half ? cfg.starColor : "#8A8A8A", opacity: half ? 0.55 : 1, fontSize: cfg.starSize, lineHeight: 1 }} className="tr-app-routes-app-widget-settings-span-2">★</span>
        );
      })}
    </span>
  );
}

function BadgePreview({ cfg, style, average = 4.7, count = 13 }) {
  const shared = { fontFamily: "var(--app-font-family)", display: "inline-flex", alignItems: "center", gap: 5 };
  if (style === "card") {
    return (
      <div style={{ ...shared, background: cfg.background, border: "1px solid #E5E7EB", borderRadius: cfg.borderRadius, padding: "6px 10px", boxShadow: "0 1px 3px rgba(0,0,0,0.06)" }} className="tr-app-routes-app-widget-settings-div-3">
        <StarRow average={average} cfg={cfg} />
        <span style={{ fontSize: cfg.starSize - 1, fontWeight: 600, color: "#111827", marginLeft: 2 }} className="tr-app-routes-app-widget-settings-span-4">{average.toFixed(1)}</span>
        <span style={{ fontSize: cfg.countFontSize, color: cfg.countColor }} className="tr-app-routes-app-widget-settings-span-5">({count} reviews)</span>
      </div>
    );
  }
  if (style === "pill") {
    return (
      <div style={{ ...shared, background: cfg.starColor + "18", border: `1px solid ${cfg.starColor}55`, borderRadius: 999, padding: "4px 10px", gap: 4 }} className="tr-app-routes-app-widget-settings-div-6">
        <span style={{ color: cfg.starColor, fontSize: cfg.starSize, lineHeight: 1 }} className="tr-app-routes-app-widget-settings-span-7">★</span>
        <span style={{ fontSize: cfg.starSize - 1, fontWeight: 600, color: "#111827" }} className="tr-app-routes-app-widget-settings-span-8">{average.toFixed(1)}</span>
        <span style={{ fontSize: cfg.countFontSize, color: cfg.countColor }} className="tr-app-routes-app-widget-settings-span-9">· {count} reviews</span>
      </div>
    );
  }
  if (style === "minimal") {
    return (
      <div style={{ ...shared, gap: 3 }} className="tr-app-routes-app-widget-settings-div-10">
        <StarRow average={average} cfg={cfg} />
        <span style={{ fontSize: cfg.countFontSize, color: cfg.countColor, marginLeft: 2 }} className="tr-app-routes-app-widget-settings-span-11">{average.toFixed(1)} ({count})</span>
      </div>
    );
  }
  if (style === "text") {
    return (
      <div style={{ ...shared, gap: 6, flexWrap: "wrap" }} className="tr-app-routes-app-widget-settings-div-12">
        <StarRow average={average} cfg={cfg} />
        <span style={{ fontSize: cfg.countFontSize + 2, fontWeight: 600, color: "#111827" }} className="tr-app-routes-app-widget-settings-span-13">
          {average.toFixed(1)} Stars From {count.toLocaleString("en-US")} Reviews
          {cfg.secondaryStat ? <span style={{ color: cfg.countColor, fontWeight: 500 }} className="tr-app-routes-app-widget-settings-span-14"> | {cfg.secondaryStat}</span> : null}
        </span>
      </div>
    );
  }
  return (
    <div style={{ ...shared, background: cfg.background, borderRadius: cfg.borderRadius, padding: "2px 6px" }} className="tr-app-routes-app-widget-settings-div-15">
      <StarRow average={average} cfg={cfg} />
      <span style={{ fontSize: cfg.starSize - 1, fontWeight: 600, color: "#111827", marginLeft: 4 }} className="tr-app-routes-app-widget-settings-span-16">{average.toFixed(1)}</span>
      <span style={{ fontSize: cfg.countFontSize, color: cfg.countColor, marginLeft: 3 }} className="tr-app-routes-app-widget-settings-span-17">- {count} reviews</span>
    </div>
  );
}

const STYLE_NAMES = [["compact", "Compact"], ["card", "Card"], ["pill", "Pill"], ["minimal", "Minimal"], ["text", "Text"]];
const STAR_DIV = '<div data-trust-product-id="{{ product.id }}"></div>';
const clamp = (v, min, max) => Math.min(max, Math.max(min, Number(v) || min));

export default function StarBadgeSettings({ settings }) {
  const fetcher = useFetcher();
  const t = useAdminT();
  useActionFeedback(fetcher.data, { success: "Star badge settings saved" });
  const [device, setDevice] = useState("desktop");

  const [widgetStyle, setWidgetStyle]   = useState(settings.widgetStyle || "compact");
  const [starColor, setStarColor]       = useState(settings.starColor);
  const [starSize, setStarSize]         = useState(settings.starSize);
  const [countColor, setCountColor]     = useState(settings.countColor);
  const [countFontSize, setCountFontSize] = useState(settings.countFontSize);
  const [background, setBackground]    = useState(settings.background);
  const [borderRadius, setBorderRadius] = useState(settings.borderRadius);
  const [showEmpty, setShowEmpty]       = useState(settings.showEmpty);
  const [secondaryStat, setSecondaryStat] = useState(settings.secondaryStat || "");

  const cfg = { starColor, starSize, countColor, countFontSize, background, borderRadius, secondaryStat };

  // Contextual Save Bar: shown while the settings differ from what was last saved.
  const current = { widgetStyle, starColor, starSize, countColor, countFontSize, background, borderRadius, showEmpty, secondaryStat };
  const [baseJson, setBaseJson] = useState(() => JSON.stringify(current));
  const dirty = JSON.stringify(current) !== baseJson;
  useEffect(() => {
    if (fetcher.data?.success === true) setBaseJson(JSON.stringify(current));
  }, [fetcher.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const discard = () => {
    const b = JSON.parse(baseJson);
    setWidgetStyle(b.widgetStyle); setStarColor(b.starColor); setStarSize(b.starSize); setCountColor(b.countColor);
    setCountFontSize(b.countFontSize); setBackground(b.background); setBorderRadius(b.borderRadius);
    setShowEmpty(b.showEmpty); setSecondaryStat(b.secondaryStat);
  };

  const handleSave = () => {
    fetcher.submit({
      actionType: "badge-settings",
      widgetStyle, starColor, starSize, countColor, countFontSize, background, borderRadius, showEmpty,
      secondaryStat,
    }, { method: "POST", encType: "application/json" });
  };

  const number = (label, value, set, min, max) => (
    <PTextField as="s-number-field" label={label} value={String(value)} min={min} max={max} step={1} suffix="px" details={`${min} to ${max}px`} onInput={(v) => v !== "" && set(clamp(v, min, max))} />
  );
  const color = (label, value, set, details) => <PTextField as="s-color-field" label={label} value={value} details={details} onInput={(v) => v && set(v)} />;

  return (
    <>
      <SaveBar id="star-badge-save-bar" dirty={dirty} saving={fetcher.state !== "idle"} onSave={handleSave} onDiscard={discard} saveLabel="Save" discardLabel="Discard" />
      <Card
        title="Live preview"
        note="Sample data. Changes update here while you customize your badge. Click a style to use it."
        action={
          <s-stack {...row} gap="small-300">
            {[["desktop", "Desktop"], ["mobile", "Mobile"]].map(([id, label]) => (
              <s-button key={id} variant={device === id ? "secondary" : "tertiary"} onClick={() => setDevice(id)}>{label}</s-button>
            ))}
          </s-stack>
        }
      >
        <div style={{ maxWidth: device === "mobile" ? 340 : "none", margin: "0 auto", width: "100%", display: "grid", gridTemplateColumns: device === "mobile" ? "1fr" : "minmax(0, 1fr) 220px", gap: 16 }}>
          <s-stack gap="small-200">
            {STYLE_NAMES.map(([id, label]) => (
              <s-clickable key={id} padding="small-100" borderRadius="base" border="base" background={widgetStyle === id ? "subdued" : "transparent"} aria-pressed={widgetStyle === id} onClick={() => setWidgetStyle(id)}>
                <s-grid gridTemplateColumns="80px 1fr auto" gap="small-200" alignItems="center">
                  <s-text type={widgetStyle === id ? "strong" : "generic"}>{label}</s-text>
                  <span><BadgePreview cfg={cfg} style={id} /></span>
                  {widgetStyle === id ? <s-icon type="check" /> : <span />}
                </s-grid>
              </s-clickable>
            ))}
          </s-stack>
          <s-stack gap="small-200">
            <Sub>On a product card</Sub>
            <div style={{ border: "1px solid #ebebeb", borderRadius: 12, overflow: "hidden" }}>
              <div style={{ height: 110, background: "#f1f1f1", display: "grid", placeItems: "center", color: "#616161" }}>Product photo</div>
              <div style={{ padding: 12, display: "grid", gap: 6 }}><Sub>Brand</Sub><Strong>Product name</Strong><span><BadgePreview cfg={cfg} style={widgetStyle} /></span></div>
            </div>
          </s-stack>
        </div>
      </Card>
      <s-grid gridTemplateColumns="repeat(auto-fit, minmax(260px, 1fr))" gap="base">
        <Card title={t.badgeStyle}>
          <PolarisSelect label={t.displayStyle} value={widgetStyle} onChange={setWidgetStyle} options={STYLE_OPTIONS} details="Choose how the rating badge looks on product cards" />
          <PTextField label={t.secondaryStat} placeholder="e.g. 1.5M+ Servings" value={secondaryStat} details="Shown after a divider in the Text style. Leave empty to hide." onInput={setSecondaryStat} />
        </Card>
        <Card title={t.stars}>{color(t.starColor, starColor, setStarColor)}{number(t.starSize, starSize, setStarSize, 10, 30)}</Card>
        <Card title={t.countText}>{color(t.countColor, countColor, setCountColor)}{number(t.countFontSize, countFontSize, setCountFontSize, 10, 20)}</Card>
        <Card title={t.bgShape}>{color(t.backgroundColor, background, setBackground, "Used by Card and Compact styles")}{number(t.borderRadius, borderRadius, setBorderRadius, 0, 20)}</Card>
      </s-grid>
      <Card title={t.options}>
        <PSwitch label={t.showEmpty} details="Display the badge even when no reviews exist yet" checked={showEmpty} onChange={setShowEmpty} />
      </Card>
      <Card title="Installation" note={'This badge appears wherever you add the code below to your theme, or use the "Install Widget" button on the Reviews page (Home) to add it automatically.'}>
        <Code>{STAR_DIV}</Code>
      </Card>
    </>
  );
}
