import { useEffect, useState } from "react";
import { useFetcher, useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { SHELL_C } from "../components/WidgetCustomizeShell";
import { PSwitch, PTextArea, PTextField } from "../components/PolarisFields";
import { Card, Empty, SettingsPage, copyText } from "../components/SettingsParts";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import AdvancedPaywall from "../components/AdvancedPaywall";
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
    mediaOnly: coupon?.mediaOnly ?? false,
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
  const mediaOnly = Boolean(body.mediaOnly);

  await prisma.reviewCoupon.upsert({
    where: { shop: session.shop },
    update: { enabled: enabled && Boolean(code), code, message, mediaOnly },
    create: { shop: session.shop, enabled: enabled && Boolean(code), code, message, mediaOnly },
  });

  return { success: true, enabled: enabled && Boolean(code) };
}

// ─── Preview ───────────────────────────────────────────────────────────────────
function CouponPreview({ enabled, code, message }) {
  if (!enabled || !code) {
    return <Empty>Turn this on and set a code to see what customers will get after submitting a review.</Empty>;
  }
  return (
    <s-box background="subdued" borderRadius="base" padding="large">
      <s-stack alignItems="center" gap="base">
        <s-text>{message}</s-text>
        <div style={{ display: "flex", alignItems: "center", gap: 12, background: "#fff", border: "1px dashed #8a8a8a", borderRadius: 8, padding: "8px 8px 8px 16px" }}>
          <b style={{ fontFamily: "ui-monospace, monospace", fontSize: 15 }}>{code}</b>
          <s-button variant="primary" onClick={() => copyText(code, "Code copied")}>Copy</s-button>
        </div>
      </s-stack>
    </s-box>
  );
}

// ─── Component ─────────────────────────────────────────────────────────────────
export default function ReviewCouponSettings() {
  const initial = useLoaderData();
  const fetcher = useFetcher();

  const [enabled, setEnabled] = useState(initial.enabled);
  const [code, setCode]       = useState(initial.code);
  const [message, setMessage] = useState(initial.message);
  const [mediaOnly, setMediaOnly] = useState(initial.mediaOnly);

  useActionFeedback(fetcher.data, { success: "Review coupon saved" });

  // Contextual Save Bar: shown while the fields differ from what was last saved.
  const [base, setBase] = useState({ enabled: initial.enabled, code: initial.code, message: initial.message, mediaOnly: initial.mediaOnly });
  const dirty = enabled !== base.enabled || code !== base.code || message !== base.message || mediaOnly !== base.mediaOnly;
  const saving = fetcher.state !== "idle";
  useEffect(() => {
    if (fetcher.data?.success === true) {
      const next = { enabled: Boolean(fetcher.data.enabled), code: code.trim(), message, mediaOnly };
      setBase(next);
      setEnabled(next.enabled);
      setCode(next.code);
    }
  }, [fetcher.data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!initial.isPro) {
    return (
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
    );
  }

  const discard = () => { setEnabled(base.enabled); setCode(base.code); setMessage(base.message); setMediaOnly(base.mediaOnly); };

  const save = () => {
    if (enabled && !code.trim()) {
      notify("Enter a discount code first, or turn the coupon off.", { isError: true });
      return;
    }
    fetcher.submit(
      { enabled, code, message, mediaOnly },
      { method: "POST", encType: "application/json" },
    );
  };

  return (
    <SettingsPage
      title="Review coupon"
      advanced
      intro="Reward customers for reviewing. When this is on, a discount code you've already created in Shopify Discounts is shown to the customer right after they submit a review, ready to copy and use."
    >
      <SaveBar id="review-coupon-save-bar" dirty={dirty} saving={saving} onSave={save} onDiscard={discard} saveLabel="Save" discardLabel="Discard" />
      <Card title="Coupon">
        <PSwitch label="Show a coupon after a review is submitted" checked={enabled} onChange={setEnabled} />
        <PSwitch
          label="Only for reviews with a photo or video"
          checked={mediaOnly}
          onChange={setMediaOnly}
          details={mediaOnly
            ? "Customers get the code after their first review that includes a photo or video. Any rating counts, so the reward never depends on what they say."
            : "Customers get the code after their first review. Any rating counts, so the reward never depends on what they say."}
        />
        <PTextField
          label="Discount code"
          value={code}
          onInput={setCode}
          placeholder="e.g. THANKYOU10"
          details="This must already exist as an active discount in Shopify Admin → Discounts. This page only displays it; it doesn't create or manage the discount itself."
        />
        <PTextArea label="Message shown with the code" rows={3} value={message} onInput={setMessage} details="Keep it short; it's shown right above the code." />
      </Card>
      <Card title="What the customer sees">
        <CouponPreview enabled={enabled} code={code} message={message} />
      </Card>
    </SettingsPage>
  );
}
