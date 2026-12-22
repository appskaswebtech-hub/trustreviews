import { useEffect, useState } from "react";
import { Link, useFetcher, useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { SHELL_C, ToggleField, TextFieldInput, Field } from "../components/WidgetCustomizeShell";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import AdvancedPaywall from "../components/AdvancedPaywall";
import ProBadge from "../components/ProBadge";
import { useActionFeedback } from "../utils/useActionFeedback";
import { notify } from "../utils/dialogs";
import SaveBar from "../components/SaveBar";

const DEFAULT_MESSAGE = "Thanks for your review! Use the code below to save on your next order.";

// ─── Loader ────────────────────────────────────────────────────────────────────
export async function loader({ request }) {
  const { session } = await authenticate.admin(request);

  const isPro = await hasAdvancedAccess(session.shop);
  const coupon = await prisma.reviewCoupon.findUnique({ where: { shop: session.shop } });

  return {
    isPro,
    enabled: coupon?.enabled ?? false,
    code:    coupon?.code    ?? "",
    message: coupon?.message ?? DEFAULT_MESSAGE,
  };
}

// ─── Action ────────────────────────────────────────────────────────────────────
export async function action({ request }) {
  const { session } = await authenticate.admin(request);

  const isPro = await hasAdvancedAccess(session.shop);
  if (!isPro) return { success: false, message: "Review Coupon requires the Advanced plan." };

  const body = await request.json();

  const enabled = Boolean(body.enabled);
  const code = String(body.code || "").trim();
  const message = String(body.message || "").trim() || DEFAULT_MESSAGE;

  await prisma.reviewCoupon.upsert({
    where: { shop: session.shop },
    update: { enabled: enabled && Boolean(code), code, message },
    create: { shop: session.shop, enabled: enabled && Boolean(code), code, message },
  });

  return { success: true, enabled: enabled && Boolean(code) };
}

// ─── Preview ───────────────────────────────────────────────────────────────────
function CouponPreview({ enabled, code, message }) {
  if (!enabled || !code) {
    return (
      <div style={{
        border: `1px dashed ${SHELL_C.border}`, borderRadius: 12, padding: "28px 24px",
        textAlign: "center", color: SHELL_C.muted, fontSize: 13,
      }} className="tr-app-routes-app-review-coupon-div-1">
        Turn this on and set a code to see what customers will get after submitting a review.
      </div>
    );
  }
  return (
    <div style={{
      background: SHELL_C.surface, border: `1px solid ${SHELL_C.border}`, borderRadius: 12,
      padding: "24px 26px", textAlign: "center",
    }} className="tr-app-routes-app-review-coupon-div-2">
      <div style={{ fontSize: 13, color: SHELL_C.text, marginBottom: 16, lineHeight: 1.6 }} className="tr-app-routes-app-review-coupon-div-3">{message}</div>
      <div style={{
        display: "inline-flex", alignItems: "center", gap: 10,
        border: `1.5px dashed ${SHELL_C.accent}`, borderRadius: 9, padding: "10px 16px",
        background: SHELL_C.accentLt,
      }} className="tr-app-routes-app-review-coupon-div-4">
        <span style={{ fontFamily: "monospace", fontSize: 15, fontWeight: 600, color: SHELL_C.text, letterSpacing: ".04em" }} className="tr-app-routes-app-review-coupon-span-5">{code}</span>
        <span style={{
          fontSize: 11.5, fontWeight: 600, color: SHELL_C.onAccent, background: SHELL_C.accent,
          borderRadius: 6, padding: "5px 11px",
        }} className="tr-app-routes-app-review-coupon-span-6">Copy</span>
      </div>
    </div>
  );
}

// ─── Component ─────────────────────────────────────────────────────────────────
export default function ReviewCouponSettings() {
  const initial = useLoaderData();
  const fetcher = useFetcher();

  const [enabled, setEnabled] = useState(initial.enabled);
  const [code, setCode]       = useState(initial.code);
  const [message, setMessage] = useState(initial.message);

  useActionFeedback(fetcher.data, { success: "Review coupon saved" });

  // Contextual Save Bar: shown while the fields differ from what was last saved.
  const [base, setBase] = useState({ enabled: initial.enabled, code: initial.code, message: initial.message });
  const dirty = enabled !== base.enabled || code !== base.code || message !== base.message;
  const saving = fetcher.state !== "idle";
  useEffect(() => {
    if (fetcher.data?.success === true) {
      const next = { enabled: Boolean(fetcher.data.enabled), code: code.trim(), message };
      setBase(next);
      setEnabled(next.enabled);
      setCode(next.code);
    }
  }, [fetcher.data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!initial.isPro) {
    return (
      <div style={{ minHeight: "100vh", background: SHELL_C.bg, fontFamily: "var(--app-font-family)" }} className="tr-app-routes-app-review-coupon-div-7">
        <AdvancedPaywall
          title="Review Coupon — Advanced Plan"
          description="Reward customers for reviewing — show a discount code right after they submit a review."
          features={[
            "Thank-you discount code display",
            "Custom thank-you message",
            "Works with any Shopify discount",
            "Everything else in Advanced",
          ]}
          accentColor={SHELL_C.accent}
        />
      </div>
    );
  }

  const discard = () => { setEnabled(base.enabled); setCode(base.code); setMessage(base.message); };

  const save = () => {
    if (enabled && !code.trim()) {
      notify("Enter a discount code first, or turn the coupon off.", { isError: true });
      return;
    }
    fetcher.submit(
      { enabled, code, message },
      { method: "POST", encType: "application/json" },
    );
  };

  return (
    <div style={{ minHeight: "100vh", background: SHELL_C.bg, fontFamily: "var(--app-font-family)" }} className="tr-app-routes-app-review-coupon-div-8">
      <SaveBar id="review-coupon-save-bar" dirty={dirty} saving={saving} onSave={save} onDiscard={discard} saveLabel="Save" discardLabel="Discard" />
      {/* ── Topbar ── */}
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "0 24px", height: 56,
        background: SHELL_C.surface, borderBottom: `1px solid ${SHELL_C.border}`,
        position: "sticky", top: 0, zIndex: 100,
        boxShadow: "0 1px 4px rgba(0,0,0,.06)",
      }} className="tr-app-routes-app-review-coupon-div-9">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }} className="tr-app-routes-app-review-coupon-div-10">
          <Link to="/app" style={{
            display: "flex", alignItems: "center", justifyContent: "center",
            width: 32, height: 32, borderRadius: 8, border: `1px solid ${SHELL_C.border}`,
            color: SHELL_C.text, textDecoration: "none", fontSize: 14, background: SHELL_C.bg,
          }}>←</Link>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }} className="tr-app-routes-app-review-coupon-div-11">
            <Link to="/app" style={{ fontSize: 13, color: SHELL_C.muted, textDecoration: "none" }}>Home</Link>
            <span style={{ fontSize: 13, color: SHELL_C.muted }} className="tr-app-routes-app-review-coupon-span-12">/</span>
            <span style={{ fontSize: 13, fontWeight: 600, color: SHELL_C.text }} className="tr-app-routes-app-review-coupon-span-13">Review Coupon</span><ProBadge size="sm" style={{ marginLeft: 2 }} />
          </div>
        </div>

      </div>

      {/* ── Content ── */}
      <div style={{ maxWidth: 640, margin: "0 auto", padding: "28px 24px" }} className="tr-app-routes-app-review-coupon-div-17">
        <div style={{ marginBottom: 24 }} className="tr-app-routes-app-review-coupon-div-18">
          <h2 style={{ fontSize: 20, fontWeight: 600, color: SHELL_C.text, margin: "0 0 6px" }} className="tr-app-routes-app-review-coupon-h2-19">Review Coupon<ProBadge /></h2>
          <p style={{ fontSize: 13, color: SHELL_C.muted, margin: 0, lineHeight: 1.6 }} className="tr-app-routes-app-review-coupon-p-20">
            Reward customers for reviewing. When this is on, a discount code you've already created in
            Shopify Discounts is shown to the customer right after they submit a review, ready to copy and use.
          </p>
        </div>

        <div style={{
          background: SHELL_C.surface, border: `1px solid ${SHELL_C.border}`, borderRadius: 14,
          padding: 22, marginBottom: 20, display: "flex", flexDirection: "column", gap: 18,
        }} className="tr-app-routes-app-review-coupon-div-21">
          <ToggleField
            label="Show a coupon after a review is submitted"
            checked={enabled}
            onChange={setEnabled}
          />

          <TextFieldInput
            label="Discount code"
            value={code}
            onChange={setCode}
            placeholder="e.g. THANKYOU10"
            helpText="This must already exist as an active discount in Shopify Admin → Discounts. This page only displays it — it doesn't create or manage the discount itself."
          />

          <Field label="Message shown with the code" helpText="Keep it short — it's shown right above the code.">
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={3}
              style={{
                width: "100%", border: "1px solid #8A8A8A", borderRadius: 8,
                padding: "9px 11px", fontSize: 13, fontFamily: "inherit", color: SHELL_C.text,
                resize: "vertical", boxSizing: "border-box",
              }}
             className="tr-app-routes-app-review-coupon-textarea-22"/>
          </Field>
        </div>

        <div style={{ fontSize: 11.5, fontWeight: 600, color: SHELL_C.muted, textTransform: "uppercase", letterSpacing: ".06em", marginBottom: 10 }} className="tr-app-routes-app-review-coupon-div-23">
          What the customer sees
        </div>
        <CouponPreview enabled={enabled} code={code} message={message} />
      </div>
    </div>
  );
}
