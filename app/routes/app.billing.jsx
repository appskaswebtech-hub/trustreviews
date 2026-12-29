// app/routes/app.billing.jsx



import { useLoaderData, useNavigation, useFetcher } from "react-router";
import { useEffect } from "react";


import { authenticate } from "../shopify.server";

import db from "../db.server";

import {

  getShopPlan,

  createSubscription,

  cancelSubscription,

  syncSubscriptionStatus,

  isDevStore,

} from "../billing.server";

import { SettingsPage, Strong, Sub, flag } from "../components/SettingsParts";

import { confirmDialog } from "../utils/dialogs";
import { useActionFeedback } from "../utils/useActionFeedback";




/* ── Required by React Router v7 in production ── */

export function headers() {

  return {};

}



export function ErrorBoundary() {

  return (

    <div style={{ fontFamily: "var(--app-font-family)", padding: 40, textAlign: "center" }} className="tr-app-routes-app-billing-div-1">

      <div style={{ fontSize: 16, fontWeight: 600, color: "#a5423b" }} className="tr-app-routes-app-billing-div-2">

        Something went wrong on the billing page.

      </div>

    </div>

  );

}



/* ── Loader ── */

export const loader = async ({ request }) => {

  const { admin, session } = await authenticate.admin(request);

  await getShopPlan(session.shop);



  const dev = await isDevStore(admin);



  const url = new URL(request.url);

  const chargeId = url.searchParams.get("charge_id");

  if (chargeId) {

    await syncSubscriptionStatus(admin, session.shop);

  }



  const activePlan = await syncSubscriptionStatus(admin, session.shop);

  return { plan: activePlan, isDevStore: dev };

};



/* ── Action ── */

export const action = async ({ request }) => {

  const { admin, session } = await authenticate.admin(request);

  const formData = await request.formData();

  const actionType = formData.get("actionType");



  const dev = await isDevStore(admin);

  if (dev) return { error: "Dev stores do not require a subscription." };



  if (actionType === "subscribe") {

    const appUrl = process.env.SHOPIFY_APP_URL?.replace(/\/$/, "");

    const apiKey = process.env.SHOPIFY_API_KEY;

    if (!appUrl) throw new Error("SHOPIFY_APP_URL is not set in .env");

    if (!apiKey) throw new Error("SHOPIFY_API_KEY is not set in .env");



    const storeName = session.shop.replace(".myshopify.com", "");

    const returnUrl = `https://admin.shopify.com/store/${storeName}/apps/${apiKey}/app/billing`;



    console.log("[billing] returnUrl:", returnUrl);



    const { confirmationUrl, subscriptionId } = await createSubscription(

      admin,

      session.shop,

      returnUrl,

    );



    console.log("[billing] confirmationUrl:", confirmationUrl);



    // Not "active" yet — the merchant hasn't approved the charge on

    // Shopify's confirmation screen. isAdvancedOrHigher() requires

    // status === "active", so recording it as "pending" here keeps them

    // gated on Free until this route's own loader re-runs syncSubscriptionStatus

    // on return and confirms the real state from Shopify.

    // A store that is already on an active Advanced plan keeps it (and its
    // subscription id) while the new charge waits for approval; the webhook
    // and syncSubscriptionStatus switch it over once Shopify confirms.
    const existing = await db.shopPlan.findUnique({ where: { shop: session.shop } });
    const alreadyPaying = existing?.plan === "advanced" && existing?.status === "active";
    if (!alreadyPaying) {
      await db.shopPlan.upsert({
        where: { shop: session.shop },
        update: { subscriptionId, status: "pending" },
        create: { shop: session.shop, plan: "free", subscriptionId, status: "pending" },
      });
    }



    return { confirmationUrl };

  }



  if (actionType === "cancel") {

    const shopPlan = await db.shopPlan.findUnique({ where: { shop: session.shop } });

    if (shopPlan?.subscriptionId) {

      await cancelSubscription(admin, shopPlan.subscriptionId);

    }

    await db.shopPlan.update({

      where: { shop: session.shop },

      data: { plan: "free", subscriptionId: null, status: "active" },

    });

    return { ok: true, message: "You're now on the Free plan" };

  }



  return null;

};



/* ── Styles ── */

/* ── Page ── */

export default function BillingPage() {

  const { plan, isDevStore: devStore } = useLoaderData();

  const fetcher = useFetcher();

  // Subscribing hands off to Shopify's approval screen, so only the cancel
  // result (or an error) needs feedback here.
  useActionFeedback(fetcher.data, { silent: (r) => Boolean(r.confirmationUrl) });

  const navigation = useNavigation();

  const isLoading = navigation.state !== "idle" || fetcher.state !== "idle";

  const isAdvanced = plan === "advanced";



  // Send the merchant to Shopify's charge approval page. A raw
  // window.top.location write throws SecurityError inside the admin iframe;
  // window.open(url, "_top") is allowed once App Bridge has loaded.
  const confirmationUrl = fetcher.data?.confirmationUrl;
  useEffect(() => {
    if (confirmationUrl) window.open(confirmationUrl, "_top");
  }, [confirmationUrl]);



  const handleSubscribe = () => {

    const fd = new FormData();

    fd.append("actionType", "subscribe");

    fetcher.submit(fd, { method: "post" });

  };



  const handleCancel = async () => {

    if (!(await confirmDialog("You'll lose Advanced features.", { title: "Downgrade to Free?", confirmLabel: "Downgrade", destructive: true }))) return;

    const fd = new FormData();

    fd.append("actionType", "cancel");

    fetcher.submit(fd, { method: "post" });

  };



  const plans = [
    {
      id: "free",
      name: "Free",
      price: "Free",
      features: FREE_FEATURES,
      current: !isAdvanced,
      button: !devStore && isAdvanced ? { label: "Downgrade to Free", onClick: handleCancel } : null,
    },
    {
      id: "advanced",
      name: "Advanced",
      price: "$9.99",
      period: "month",
      trial: "10-day free trial",
      features: ADVANCED_FEATURES,
      current: isAdvanced,
      badge: devStore ? "Free for development stores" : null,
      button: !devStore && !isAdvanced ? { label: "Upgrade to Advanced", onClick: handleSubscribe, primary: true } : null,
    },
  ];

  return (
    <SettingsPage
      title="Billing"
      intro="Choose the plan that fits your store."
      badge={!devStore && <s-badge tone="success">{`You're on ${isAdvanced ? "Advanced" : "Free"}`}</s-badge>}
    >
      {devStore && (
        <s-banner tone="info">
          <s-paragraph>Development store detected: the <b>Advanced plan is free</b> for development and testing.</s-paragraph>
        </s-banner>
      )}
      <s-grid gridTemplateColumns="repeat(auto-fit, minmax(250px, 1fr))" gap="base">
        {plans.map((plan) => (
          <s-section key={plan.id} accessibilityLabel={`${plan.name} plan`}>
            <s-stack gap="base">
              <s-grid gridTemplateColumns="1fr auto" alignItems="center" gap="small-200">
                <s-heading>{plan.name}</s-heading>
                {plan.badge ? <s-badge tone="info">{plan.badge}</s-badge> : plan.current ? <s-badge tone="success">Current plan</s-badge> : <span />}
              </s-grid>
              <span><b style={{ fontSize: 28, lineHeight: "34px" }}>{plan.price}</b> {plan.period && <Sub>/ {plan.period}</Sub>}</span>
              {plan.trial && <Sub>{plan.trial}</Sub>}
              {plan.button ? (
                <s-button variant={plan.button.primary ? "primary" : "secondary"} loading={flag(isLoading)} onClick={plan.button.onClick}>{plan.button.label}</s-button>
              ) : (
                <s-button disabled="">{plan.current ? "Current plan" : plan.name}</s-button>
              )}
              <s-divider />
              <Strong>Features</Strong>
              {plan.features.map((f) => (
                <s-grid key={f} gridTemplateColumns="auto 1fr" gap="small-200" alignItems="start">
                  <s-icon type="check" tone="success" />
                  <s-text>{f}</s-text>
                </s-grid>
              ))}
            </s-stack>
          </s-section>
        ))}
      </s-grid>
      <Sub>All charges are billed in USD. Recurring and usage-based charges are billed every 30 days.</Sub>
    </SettingsPage>
  );
}

const FREE_FEATURES = [
  "All core review widgets",
  "Review Wall, Homepage Reviews (5 layouts)",
  "Questions & Answers widget",
  "CSV import/export, bulk moderation actions",
  "15-language storefront",
  "PageFly & GemPages support",
  "SEO Schema & Tags",
];
const ADVANCED_FEATURES = [
  "Everything in Free, plus:",
  "Product groups — shared reviews across products",
  "Google Reviews — Business Profile sync",
  "Custom Template Builder — 20+ blocks",
  "8 more Homepage Reviews layouts",
  "Instagram-style Stories & Photo + Review Slider widgets",
  "Review analytics, analytics export & AI insight reports",
  "Design A/B tests",
  "Review QR codes",
  "Reviews API access",
  "Custom CSS/JS code injection",
  "Review-Reward Coupon thank-you discount",
  "Photo/video-only reward coupons",
  "Automatic review request emails (Klaviyo / Flow)",
  "Multi-store review sync",
  "All integrations — Klaviyo, Mailchimp, etc.",
  "Priority customer support",
  "Automatic feature updates",
  "High-performance and scalable setup",
];
