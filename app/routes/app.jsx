import { useEffect } from "react";
import { Link, Outlet, useLoaderData, useLocation, useRouteError, redirect } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { AppProvider } from "@shopify/shopify-app-react-router/react";
import { NavMenu } from "@shopify/app-bridge-react";

import { AppProvider as PolarisProvider } from "@shopify/polaris";
import enTranslations from "@shopify/polaris/locales/en.json";

import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { syncSubscriptionStatus, isDevStore, getShopPlan } from "../billing.server";
import { signOnboardingToken } from "../utils/onboarding-token.server";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import { APP_SETTINGS, isSettingOn } from "../utils/appSettings.server";
import { connectSupportly, getSupportlyStatus } from "../supportly.server";
import EmbeddedOnboardingModal from "../components/EmbeddedOnboardingModal";
import FreePlanUpsellModal from "../components/FreePlanUpsellModal";
import AppFeedbackModal from "../components/AppFeedbackModal";
import { getFeedbackPrompt } from "../utils/appFeedback.server";
import HelpButton from "../components/HelpButton";
import AdminTitleBar from "../components/AdminTitleBar";
import SetupPrompts from "../components/SetupPrompts";
import SupportlyChat from "../components/SupportlyChat";
import SettingsLayout, { isSettingsPath } from "../components/SettingsLayout";

const OWN_HELP_LINK = new Set(["/app", "/app/analytics", "/app/widgets"]);
const hasOwnHelpLink = (pathname) => OWN_HELP_LINK.has(pathname.replace(/\/+$/, "") || "/app") || isSettingsPath(pathname);
import "@shopify/polaris/build/esm/styles.css";
// Inter font and brand variables (--app-font-family etc.) used by every admin page.
import "../global.css";
import "../a11y-contrast.css";

export const loader = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);

  const url = new URL(request.url);

  // Coming back from the Shopify subscription-approval screen after the
  // onboarding wizard (on our own domain, outside the iframe) started a
  // charge — finish the job now that we're back in the embedded app.
  if (url.searchParams.get("step") === "complete") {
    await syncSubscriptionStatus(admin, session.shop);
    await prisma.store.upsert({
      where: { shop: session.shop },
      update: { onboardingCompleted: true, onboardingCompletedAt: new Date() },
      create: { shop: session.shop, onboardingCompleted: true, onboardingCompletedAt: new Date() },
    });

    // Drop only the one-time step/charge params — keep shop/host/embedded so
    // this redirect stays a normal in-iframe navigation instead of dropping
    // the context the embedded app needs (same class of bug as before).
    const cleanParams = new URLSearchParams(url.search);
    cleanParams.delete("step");
    cleanParams.delete("charge_id");
    const cleanSearch = cleanParams.toString();
    throw redirect(`/app${cleanSearch ? `?${cleanSearch}` : ""}`);
  }

  const store = await prisma.store.findUnique({
    where: { shop: session.shop },
    select: {
      language: true, onboardingCompleted: true, onboardingStep: true,
      onboardingStandaloneShown: true, businessType: true, isDropshipper: true,
      freeUpsellShown: true, onboardingPopupDismissed: true,
    },
  });

  let onboardingCompleted = store?.onboardingCompleted ?? false;
  let devStore = false;

  if (!onboardingCompleted) {
    devStore = await isDevStore(admin);

    // They reached the Plan step (onboardingStep 3) in an earlier visit but
    // never explicitly chose Advanced or Free, then left. Don't keep showing
    // onboarding forever — silently finalize as Free (Advanced for dev
    // stores, same as an explicit "Continue with Free" would do) and let
    // them straight into the dashboard with no popup at all.
    if ((store?.onboardingStep ?? 0) >= 3) {
      if (devStore) {
        await prisma.shopPlan.upsert({
          where: { shop: session.shop },
          update: { plan: "advanced", status: "active" },
          create: { shop: session.shop, plan: "advanced", status: "active" },
        });
      } else {
        await getShopPlan(session.shop);
      }
      await prisma.store.update({
        where: { shop: session.shop },
        data: { onboardingCompleted: true, onboardingCompletedAt: new Date() },
      });
      onboardingCompleted = true;
    }
  }

  // Not onboarded yet. The very first time (never shown the standalone page
  // before), send the merchant there — on our own domain, outside the
  // Shopify admin iframe. A plain `?shop=` param can't be trusted there
  // (anyone could tamper with it), so we hand over a short-lived signed
  // token instead. Every visit after that, show a dismissible popup INSIDE
  // the embedded app instead — the rest of the app (nav, dashboard, every
  // route) stays fully accessible either way; dismissing the popup just
  // means Free plan applies, same as never opening it.
  let onboardingUrl = null;
  let onboardingModalData = null;
  let onboardingPrompt = null;
  if (!onboardingCompleted) {
    // The standalone page lives on the app's own domain, outside the Shopify
    // admin. It stays in the code but is switched off by default (AppSetting
    // "onboarding.standalone"); with it off, onboarding runs as the embedded
    // popup inside the admin instead.
    const standaloneOnboarding = await isSettingOn(APP_SETTINGS.onboardingStandalone);
    if (standaloneOnboarding && !store?.onboardingStandaloneShown) {
      const appUrl = (process.env.SHOPIFY_APP_URL || "").replace(/\/$/, "");
      const token = signOnboardingToken(session.shop);
      onboardingUrl = `${appUrl}/onboarding?token=${encodeURIComponent(token)}`;
    } else if (!store?.onboardingPopupDismissed) {
      const wizardData = {
        isDevStore: devStore,
        initialStep: store?.onboardingStep || 0,
        initial: {
          businessType: store?.businessType || "",
          isDropshipper: store?.isDropshipper || "",
        },
      };
      // A popup that opens by itself is switched off by default (AppSetting
      // "onboarding.popup"). Instead the dashboard shows a dismissible banner
      // and the wizard only opens when the merchant clicks it.
      if (await isSettingOn(APP_SETTINGS.onboardingPopup)) onboardingModalData = wizardData;
      else onboardingPrompt = wizardData;
    }
  }

  // Separate, independent condition from the onboarding flow above: once
  // onboarding is actually done and the shop is on the Free plan (never
  // upgraded — not even a grandfathered legacy store), show a one-time
  // "try Advanced" nudge on their next app open. Fires at most once ever,
  // tracked by its own flag so it never re-shows after being dismissed.
  let showFreeUpsell = false;
  let upsellPrompt = false;
  const showPromos = await isSettingOn(APP_SETTINGS.promos);
  const upsellPopupOn = await isSettingOn(APP_SETTINGS.upsellPopup);
  if ((showPromos || upsellPopupOn) && onboardingCompleted && !store?.freeUpsellShown) {
    const isPro = await hasAdvancedAccess(session.shop);
    if (!isPro) {
      if (upsellPopupOn) {
        await prisma.store.update({
          where: { shop: session.shop },
          data: { freeUpsellShown: true },
        });
        showFreeUpsell = true;
      } else {
        // Popup off (AppSetting "upsell.popup"): offer it as a dismissible
        // banner instead; freeUpsellShown is set when they dismiss it.
        upsellPrompt = true;
      }
    }
  }

  // The chat button only appears once the shop is registered with Supportly.
  // afterAuth does that on install, so this only catches shops that installed
  // before it existed: one attempt, never retried, since lastSyncedAt is set
  // either way.
  let { connected: supportlyChat, configured, lastSyncedAt } = await getSupportlyStatus(session.shop);
  if (configured && !lastSyncedAt) {
    const registered = await connectSupportly(session);
    supportlyChat = registered.ok;
  }

  // Admin feedback popup (AppSetting "feedback.popup"): 30 min after first
  // use, max 3 times a day, X hides it for that day, Submit for good. Not stacked on
  // top of the onboarding or upsell popups.
  const feedbackPrompt = onboardingUrl || onboardingModalData || showFreeUpsell
    ? null
    : await getFeedbackPrompt(session.shop);

  return {
    apiKey: process.env.SHOPIFY_API_KEY || "",
    lang: store?.language || "en",
    onboardingUrl,
    onboardingModalData,
    onboardingPrompt,
    upsellPrompt,
    showPromos,
    showFreeUpsell,
    supportlyChat,
    feedbackPrompt,
  };
};

export default function App() {
  const { apiKey, onboardingUrl, onboardingModalData, onboardingPrompt, upsellPrompt, showPromos, showFreeUpsell, supportlyChat, feedbackPrompt } = useLoaderData();
  const { pathname } = useLocation();

  // AppProvider stays mounted regardless — it's what loads the App Bridge
  // script, and App Bridge is *required* to break out of the Shopify admin
  // iframe without a click (see OnboardingBounce below, and
  // EmbeddedOnboardingModal's confirmationUrl handling). Skipping it, like
  // an earlier version of this did, is why the auto-redirect threw
  // SecurityError: there was no App Bridge on the page to hand the
  // navigation off to.
  //
  // Only the very first-ever visit (onboardingUrl set) blocks the rest of
  // the app — every visit after that, the normal app renders regardless of
  // onboarding status, with the popup (if any) layered on top instead of
  // gating anything.
  return (
    <AppProvider embedded apiKey={apiKey}>
      {onboardingUrl ? (
        <OnboardingBounce url={onboardingUrl} />
      ) : (
        <PolarisProvider i18n={enTranslations}>
          <NavMenu>
            <Link to="/app" rel="home">
              Home
            </Link>

            {/* Sidebar of the admin redesign (December 2026). Every other page
                sits under Settings, with its own left menu (components/SettingsLayout). */}
            <Link to="/app/reviews">
              Reviews
            </Link>

            <Link to="/app/collect-reviews">
              Collect reviews
            </Link>

            <Link to="/app/analytics">
              Analytics
            </Link>

            <Link to="/app/settings">
              Settings
            </Link>
          </NavMenu>

          <AdminTitleBar />
          <SetupPrompts onboardingPrompt={onboardingPrompt} upsellPrompt={upsellPrompt} />
          {isSettingsPath(pathname) ? (
            <SettingsLayout showPromos={showPromos}>
              <Outlet />
            </SettingsLayout>
          ) : (
            <Outlet />
          )}
          {/* Polaris pages (Home, Analytics, Widgets, Settings) have their own help
              link at the bottom; the old footer stays on every other page. */}
          {hasOwnHelpLink(pathname) ? <div style={{ height: 72 }} /> : <HelpButton />}
          {supportlyChat && <SupportlyChat />}

          {onboardingModalData && <EmbeddedOnboardingModal {...onboardingModalData} />}
          {!onboardingModalData && showFreeUpsell && <FreePlanUpsellModal />}
          {feedbackPrompt && <AppFeedbackModal showInMs={feedbackPrompt.showInMs} />}
        </PolarisProvider>
      )}
    </AppProvider>
  );
}

// Breaks out of the Shopify admin iframe to the standalone onboarding page,
// with no click needed — the same technique Shopify's own library uses for
// its OAuth exit-iframe redirect (see @shopify/shopify-app-react-router's
// renderAppBridge helper): once App Bridge has loaded, `window.open(url,
// "_top")` is allowed to navigate the top-level tab; a raw
// `window.top.location.href` write is not.
function OnboardingBounce({ url }) {
  useEffect(() => {
    window.open(url, "_top");
  }, [url]);

  return (
    <div style={{
      fontFamily: "var(--app-font-family)",
      minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center",
      background: "#f6f6f8", padding: 28,
    }} className="tr-app-routes-app-div-1">
      <div style={{
        background: "#fff", border: "1px solid #e3e3e3", borderRadius: 14,
        padding: "32px 28px", maxWidth: 380, textAlign: "center",
      }} className="tr-app-routes-app-div-2">
        <div style={{ fontSize: 17, fontWeight: 600, color: "#17171c", marginBottom: 8 }} className="tr-app-routes-app-div-3">
          Let&apos;s get you set up
        </div>
        <p style={{ fontSize: 13.5, color: "#5C5F62", lineHeight: 1.6, marginBottom: 20 }} className="tr-app-routes-app-p-4">
          Redirecting you to a quick setup step…
        </p>
        <a
          href={url}
          target="_top"
          rel="noopener noreferrer"
          style={{
            display: "inline-block", border: "none", borderRadius: 9, padding: "11px 26px",
            background: "#111827", color: "#fff", fontSize: 13.5, fontWeight: 600,
            textDecoration: "none", cursor: "pointer",
          }}
         className="tr-app-routes-app-a-5">
          Continue →
        </a>
      </div>
    </div>
  );
}

// None of the embedded onboarding popup's submissions to
// /app/onboarding-embed should trigger this loader to revalidate:
//  - saveProgress (fired on every Continue/Skip, see
//    EmbeddedOnboardingModal's advance()) persists onboardingStep in the
//    background — a revalidation here would hit the loader's "already
//    reached the Plan step in an earlier visit — auto-finalize" fallback the
//    instant the merchant reaches the Plan step, before they've chosen a
//    plan.
//  - advance (the Plan step's "Try Advanced" button) hits that exact same
//    fallback for a different reason: saveProgress already set
//    onboardingStep to 3 the moment the Plan step was reached, so a
//    revalidation triggered by advance's own action sees onboardingStep >= 3
//    and finalizes as Free right as the popup is trying to break out to
//    Shopify's billing confirmation page — the same race that broke the
//    standalone onboarding page (see routes/onboarding.jsx's shouldRevalidate).
export function shouldRevalidate({ formAction, formData, defaultShouldRevalidate }) {
  if (formAction === "/app/onboarding-embed") {
    const actionType = formData?.get("actionType");
    if (actionType === "saveProgress" || actionType === "advance") return false;
  }
  return defaultShouldRevalidate;
}

export function ErrorBoundary() {
  return boundary.error(useRouteError());
}

export const headers = (headersArgs) => {
  return boundary.headers(headersArgs);
};