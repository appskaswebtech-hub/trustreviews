// Small form controls for the Page Builder settings panel.
import { useState } from "react";
import { notify } from "../../utils/dialogs";
import { CARD_STYLE_OPTIONS } from "../../utils/builderBlocks";
import { TrCards } from "./trCards";

const PICKER_REVIEW = { id: "p", customer: "Maya R.", rating: 5, title: "Love it", comment: "Soft, well made and arrived fast.", createdAt: "2026-12-12", isVerified: true };

// Card design chooser: a small live sample of every design.
export function CardStylePicker({ value, onChange }) {
  return (
    <div className="tr-pb-cards" role="radiogroup" aria-label="Card design">
      {CARD_STYLE_OPTIONS.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? "is-on" : ""} onClick={() => onChange(o.value)}>
          <span className="tr-pb-cards-sample" aria-hidden="true" dangerouslySetInnerHTML={{ __html: TrCards.card(PICKER_REVIEW, { style: o.value, pad: 14, radius: 12, date: false }) }} />
          <span className="tr-pb-cards-name">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, children }) {
  return (
    <div className="tr-pb-field">
      {label && <div className="tr-pb-label">{label}</div>}
      {children}
      {hint && <div className="tr-pb-hint">{hint}</div>}
    </div>
  );
}

export function TextInput({ value, onChange, placeholder }) {
  return <input className="tr-pb-input" type="text" value={value ?? ""} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />;
}

export function TextArea({ value, onChange, rows = 4, mono = false }) {
  return <textarea className={`tr-pb-input${mono ? " tr-pb-mono" : ""}`} rows={rows} value={value ?? ""} spellCheck={!mono} onChange={(e) => onChange(e.target.value)} />;
}

export function Select({ value, onChange, options = [] }) {
  return (
    <select className="tr-pb-input" value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => {
        const v = typeof o === "object" ? o.value : o;
        const l = typeof o === "object" ? o.label : o;
        return <option key={v} value={v}>{l}</option>;
      })}
    </select>
  );
}

export function Range({ value, onChange, min = 0, max = 100, step = 1, unit = "" }) {
  const v = value ?? "";
  return (
    <div className="tr-pb-range">
      <input type="range" min={min} max={max} step={step} value={v === "" ? min : v} onChange={(e) => onChange(Number(e.target.value))} aria-label="Value" />
      <span className="tr-pb-range-num">
        <input className="tr-pb-input" type="number" min={min} max={max} step={step} value={v}
          onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} />
        {unit && <span className="tr-pb-unit">{unit}</span>}
      </span>
    </div>
  );
}

const isHex = (v) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v || "");

export function Color({ value, onChange, placeholder = "Default" }) {
  return (
    <div className="tr-pb-color">
      <input type="color" value={isHex(value) ? (value.length === 4 ? `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}` : value) : "#ffffff"} onChange={(e) => onChange(e.target.value)} aria-label="Pick a colour" />
      <input className="tr-pb-input" type="text" value={value ?? ""} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function Toggle({ value, onChange, label }) {
  return (
    <label className="tr-pb-toggle">
      <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
      <span className="tr-pb-switch" aria-hidden="true" />
      <span>{label}</span>
    </label>
  );
}

export function Segmented({ value, onChange, options }) {
  return (
    <div className="tr-pb-seg" role="group">
      {options.map(([v, l]) => (
        <button key={v} type="button" className={value === v ? "is-on" : ""} aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>
      ))}
    </div>
  );
}

export function ImageField({ value, onChange }) {
  const [busy, setBusy] = useState(false);
  async function upload(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/files", { method: "POST", body: fd });
      const data = await res.json();
      if (data.success && data.url) { onChange(data.url); notify("Image uploaded"); }
      else notify(data.message || "Image upload failed. Try again or paste an image link.", { isError: true });
    } catch {
      notify("Image upload failed. Try again or paste an image link.", { isError: true });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      {value && <img src={value} alt="" className="tr-pb-img-preview" />}
      <label className="tr-pb-upload">
        {busy ? "Uploading…" : "Upload image"}
        <input type="file" accept="image/*" onChange={upload} disabled={busy} hidden />
      </label>
      <TextInput value={value} onChange={onChange} placeholder="or paste an image link" />
    </div>
  );
}

// One editor field from a BLOCK_DEFS prop description.
export function PropControl({ prop, value, onChange }) {
  switch (prop.type) {
    case "color": return <Color value={value} onChange={onChange} />;
    case "toggle": return <Toggle value={value} onChange={onChange} label={prop.label} />;
    case "range": return <Range value={value} onChange={onChange} min={prop.min} max={prop.max} unit={prop.unit} />;
    case "select": return <Select value={value} onChange={onChange} options={prop.options} />;
    case "textarea": return <TextArea value={value} onChange={onChange} />;
    case "code": return <TextArea value={value} onChange={onChange} rows={10} mono />;
    case "image": return <ImageField value={value} onChange={onChange} />;
    case "cards": return <CardStylePicker value={value || "classic"} onChange={onChange} />;
    default: return <TextInput value={value} onChange={onChange} />;
  }
}
