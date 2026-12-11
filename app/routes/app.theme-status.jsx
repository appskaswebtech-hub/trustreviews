// app/routes/app.theme-status.jsx
// Data for the dashboard's "Store setup" card (Built for Shopify 4.2.3): is the
// Trust Reviews app embed on, and which widget blocks are in the live theme.
// Loaded by the card with a fetcher after the page is up, so reading the theme
// never slows the dashboard down.
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { WIDGETS } from "../utils/widgetCatalog";
import { getThemeAppBlocks, activeWidgetKeys, showcaseAssignments } from "../utils/themeInstalls.server";
import { APP_SETTINGS, isSettingOn } from "../utils/appSettings.server";

const EMBED_HANDLE = "app-embed";
const SOCIAL_KEYS = new Set(["instagram_shopping", "instagram_feed", "instagram_stories"]);

export async function loader({ request }) {
  const { admin, session } = await authenticate.admin(request);
  const socialOn = await isSettingOn(APP_SETTINGS.socialWidgets);
  // One row per block: a widget that is only a style page for another widget's
  // block (e.g. "Reviews List Style" for "Reviews + Write a Review") is left
  // out, so the count matches what the merchant sees in the Theme Editor. The
  // shared "Reviews Showcase" block is the exception: it can show any of
  // several widgets, each counted on its own.
  const seenHandles = new Set();
  const widgets = WIDGETS.filter((w) => {
    const handle = w.blockHandle || w.embedHandle;
    if (!handle || (!socialOn && SOCIAL_KEYS.has(w.key))) return false;
    if (handle !== "reviews-widget" && seenHandles.has(handle)) return false;
    seenHandles.add(handle);
    return true;
  });

  const themeBlocks = await getThemeAppBlocks(admin, [EMBED_HANDLE, ...WIDGETS.flatMap((w) => [w.blockHandle, w.embedHandle]).filter(Boolean)]);

  const base = {
    shop: session.shop,
    apiKey: process.env.SHOPIFY_API_KEY || "",
  };
  if (!themeBlocks) return { ...base, readable: false };

  const active = activeWidgetKeys(widgets, themeBlocks, await showcaseAssignments(db, session.shop, themeBlocks));
  return {
    ...base,
    readable: true,
    embedOn: themeBlocks.some((b) => b.handle === EMBED_HANDLE),
    // The app embed is shown on its own row, the optional embeds (e.g. collection ratings) with the widgets.
    widgets: widgets.map((w) => ({
      key: w.key,
      title: w.title,
      active: active.has(w.key),
      embed: Boolean(w.embedHandle),
      handle: w.embedHandle || w.blockHandle,
      blockHandle: w.blockHandle || null,
    })),
  };
}
