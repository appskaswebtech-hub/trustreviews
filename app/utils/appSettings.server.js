// app/utils/appSettings.server.js
// Owner-controlled global switches, stored in the AppSetting table so they can
// be flipped with one SQL statement — no redeploy, no code change:
//
//   INSERT INTO AppSetting (`key`, `value`) VALUES ('onboarding.standalone', 'on')
//     ON DUPLICATE KEY UPDATE `value` = 'on';
//
// Every read fails safe to the default (table missing, DB hiccup, no row), and
// is cached briefly so these checks add no per-request cost.
import prisma from "../db.server";

export const APP_SETTINGS = {
  // "on"  = first-time merchants are sent to the standalone onboarding page on
  //         the app's own domain (outside the Shopify admin).
  // "off" = onboarding stays inside the admin, as the embedded popup.
  onboardingStandalone: { key: "onboarding.standalone", fallback: "off" },
  // "on"  = the onboarding popup opens by itself on app load (until finished).
  // "off" = no popup; a dismissible "Finish setup" banner on the dashboard
  //         opens the same wizard when the merchant clicks it.
  onboardingPopup: { key: "onboarding.popup", fallback: "off" },
  // "on"  = the one-time "Unlock more with Advanced" popup opens by itself for
  //         Free-plan shops. "off" = a dismissible banner offers it instead.
  upsellPopup: { key: "upsell.popup", fallback: "off" },
  // "on"  = promotional content is shown: the "Recommended apps" strip on the
  //         dashboard, the "More Apps" menu item and the Advanced-plan upsell
  //         banner. "off" = all of it is hidden (Built for Shopify 4.3.6).
  promos: { key: "promos.visible", fallback: "off" },
  // "on"  = Instagram & Facebook widgets and their connect page are available.
  // "off" = they are hidden from the Widgets page and the connect page redirects.
  socialWidgets: { key: "widgets.instagram_facebook", fallback: "off" },
  // "on"  = the admin feedback popup ("How are you finding Trust Reviews?")
  //         opens 30 min after first use, max 3 times a day until closed with
  //         the X or submitted. "off" = never shown. See appFeedback.server.js.
  feedbackPopup: { key: "feedback.popup", fallback: "off" },
  // "on"  = the Google Merchant Center and Google Reviews Feed integrations
  //         are listed on the Integrations page. "off" = their cards are hidden
  //         and their pages redirect. Already-connected shops keep syncing and
  //         their feed URL keeps working either way.
  googleIntegrations: { key: "integrations.google", fallback: "off" },
};

const TTL_MS = 30 * 1000;
let cache = { at: 0, values: new Map() };

async function loadAll() {
  if (Date.now() - cache.at < TTL_MS) return cache.values;
  try {
    const rows = await prisma.appSetting.findMany();
    cache = { at: Date.now(), values: new Map(rows.map((r) => [r.key, String(r.value).trim().toLowerCase()])) };
  } catch {
    // Table not created yet (or DB error): keep serving the defaults.
    cache = { at: Date.now(), values: new Map() };
  }
  return cache.values;
}

export async function getAppSetting({ key, fallback }) {
  const values = await loadAll();
  return values.get(key) ?? fallback;
}

export async function isSettingOn(setting) {
  return ["on", "true", "1", "yes"].includes(await getAppSetting(setting));
}
