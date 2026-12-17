import { useState } from "react";
import { Link, data, useLoaderData, useSubmit, useActionData } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import WidgetCustomizeShell, {
  InstallSection, ColorField, SelectField, SHELL_C,
} from "../components/WidgetCustomizeShell";
import { useActionFeedback } from "../utils/useActionFeedback";

const WIDGET_KEY = "questions_answers";

export async function loader({ request }) {
  const { session } = await authenticate.admin(request);

  const settings = await db.widget.findUnique({
    where: { shop_widgetKey: { shop: session.shop, widgetKey: WIDGET_KEY } },
    select: { accentColor: true, textColor: true, fontFamily: true },
  });

  return data({
    settings: settings || { accentColor: "#1a1a1a", textColor: "#333333", fontFamily: "inherit" },
    shop: session.shop,
    apiKey: process.env.SHOPIFY_API_KEY || "",
  });
}

export async function action({ request }) {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();

  const payload = {
    accentColor: form.get("accentColor") || "#1a1a1a",
    textColor:   form.get("textColor")   || "#333333",
    fontFamily:  form.get("fontFamily")  || "inherit",
  };

  await db.widget.upsert({
    where:  { shop_widgetKey: { shop: session.shop, widgetKey: WIDGET_KEY } },
    create: { shop: session.shop, widgetKey: WIDGET_KEY, ...payload },
    update: payload,
  });

  return data({ ok: true, saved: true });
}

const FONT_OPTIONS = [
  { label: "Inherit from theme",  value: "inherit"              },
  { label: "Inter",               value: "'Inter', sans-serif"  },
  { label: "Georgia",             value: "Georgia, serif"       },
  { label: "Playfair Display",    value: "'Playfair Display', serif" },
];

const QA_SAMPLES = [
  { q: "Is this moisturizer suitable for sensitive skin?", a: "Yes, it's dermatologically tested and safe for sensitive skin.", by: "Darlene Robertson · Jun 2, 2026" },
  { q: "How long does one bottle last?", a: "With daily use, one 50 ml bottle lasts about two months.", by: "Marcus Lee · May 18, 2026" },
  { q: "Do you ship internationally?", a: "Yes, we ship to over 40 countries. Delivery usually takes 5–10 business days.", by: "Store team · May 3, 2026" },
];

function QaPreview({ settings }) {
  const s = settings;
  return (
    <div style={{ fontFamily: s.fontFamily === "inherit" ? undefined : s.fontFamily }} className="tr-app-routes-app-widgets-qa-div-1">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }} className="tr-app-routes-app-widgets-qa-div-2">
        <h3 style={{ fontSize: 18, fontWeight: 600, margin: 0, color: s.textColor }} className="tr-app-routes-app-widgets-qa-h3-3">Questions & Answers</h3>
        <button style={{ background: s.accentColor, color: "#fff", border: "none", borderRadius: 6, padding: "9px 18px", fontSize: 13, fontWeight: 600, cursor: "default" }} className="tr-app-routes-app-widgets-qa-button-4">
          Ask a question
        </button>
      </div>
      {QA_SAMPLES.map((qa, i) => (
        <div key={i} style={{ paddingTop: 14, paddingBottom: 14, borderTop: "1px solid #eee" }} className="tr-app-routes-app-widgets-qa-div-5">
          <p style={{ fontSize: 14, fontWeight: 600, color: s.textColor, margin: "0 0 6px" }} className="tr-app-routes-app-widgets-qa-p-6">
            <span style={{ color: "#5C5F62" }} className="tr-app-routes-app-widgets-qa-span-7">Q: </span>{qa.q}
          </p>
          <p style={{ fontSize: 13, color: s.textColor, margin: "0 0 6px", lineHeight: 1.5 }} className="tr-app-routes-app-widgets-qa-p-8">
            <span style={{ color: s.accentColor, fontWeight: 600 }} className="tr-app-routes-app-widgets-qa-span-9">A: </span>{qa.a}
          </p>
          <div style={{ fontSize: 11, color: "#5C5F62" }} className="tr-app-routes-app-widgets-qa-div-10">{qa.by}</div>
        </div>
      ))}
    </div>
  );
}

function QaStylePageInner({ onDiscard }) {
  const { settings, shop, apiKey } = useLoaderData();
  const submit = useSubmit();
  const actionData = useActionData();
  useActionFeedback(actionData, { success: "Settings saved" });

  const [accentColor, setAccentColor] = useState(settings.accentColor);
  const [textColor, setTextColor]     = useState(settings.textColor);
  const [fontFamily, setFontFamily]   = useState(settings.fontFamily);

  const handleSave = () => {
    const fd = new FormData();
    fd.set("accentColor", accentColor);
    fd.set("textColor", textColor);
    fd.set("fontFamily", fontFamily);
    submit(fd, { method: "post" });
  };

  const installUrl =
    `https://${shop}/admin/themes/current/editor` +
    `?template=product&addAppBlockId=${encodeURIComponent(apiKey)}/qa&target=newAppsSection`;

  return (
    <WidgetCustomizeShell
      title="Questions & Answers"
      onSave={handleSave}
      onDiscard={onDiscard}
      installSection={
        <InstallSection
          description="Let shoppers ask questions and get answers right on your product pages."
          installUrl={installUrl}
          note={
            <span className="tr-app-routes-app-widgets-qa-span-11">
              Need to answer pending questions?{" "}
              <Link to="/app/widgets/qa-manage" style={{ color: SHELL_C.accentText, fontWeight: 600 }}>Manage questions →</Link>
            </span>
          }
        />
      }
      sections={[
        {
          key: "style", label: "Color and styling",
          content: (
            <>
              <ColorField label="Accent Color (buttons, answers)" value={accentColor} onChange={setAccentColor} />
              <ColorField label="Text Color" value={textColor} onChange={setTextColor} />
              <SelectField label="Font Family" value={fontFamily} onChange={setFontFamily} options={FONT_OPTIONS} />
            </>
          ),
        },
      ]}
      preview={<QaPreview settings={{ accentColor, textColor, fontFamily }} />}
    />
  );
}

// Discard (from the save bar) remounts the page so every field goes back to the saved values.
export default function QaStylePage() {
  const [version, setVersion] = useState(0);
  return <QaStylePageInner key={version} onDiscard={() => setVersion((v) => v + 1)} />;
}
