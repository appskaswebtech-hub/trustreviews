// app/routes/app.theme-status.jsx
// Data for the dashboard's "Store setup" card (Built for Shopify 4.2.3): is the
// Trust Reviews app embed on, and which widget blocks are in the live theme.
// Loaded by the card with a fetcher after the page is up, so reading the theme
// never slows the dashboard down.
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { WIDGETS } from "../utils/widgetCatalog";
import { getThemeAppBlocks } from "../utils/themeInstalls.server";
import { APP_SETTINGS, isSettingOn } from "../utils/appSettings.server";

const EMBED_HANDLE = "app-embed";
const SOCIAL_KEYS = new Set(["instagram_shopping", "instagram_feed", "instagram_stories"]);

// Same rules as the Widgets page: several widgets share the "reviews-widget"
// block and are told apart by its "Show this widget" setting.
function activeWidgetKeys(widgets, themeBlocks, clickedKeys) {
  const keys = new Set();
  const latestShowcaseKey = clickedKeys.find((k) =>
    widgets.some((w) => w.key === k && w.blockHandle === "reviews-widget"));

  for (const { handle, settings } of themeBlocks) {
    if (handle === "reviews-widget") {
      const key = settings.widget_key && settings.widget_key !== "auto" ? settings.widget_key : latestShowcaseKey;
      if (key) keys.add(key);
      continue;
    }
    widgets
      .filter((w) => w.blockHandle === handle || w.embedHandle === handle)
      .forEach((w) => keys.add(w.key));
  }
  return keys;
}

export async function loader({ request }) {
  const { admin, session } = await authenticate.admin(request);
  const socialOn = await isSettingOn(APP_SETTINGS.socialWidgets);
  const widgets = WIDGETS.filter((w) => (w.blockHandle || w.embedHandle) && (socialOn || !SOCIAL_KEYS.has(w.key)));

  const [themeBlocks, installs] = await Promise.all([
    getThemeAppBlocks(admin, [EMBED_HANDLE, ...WIDGETS.flatMap((w) => [w.blockHandle, w.embedHandle]).filter(Boolean)]),
    db.widgetInstall.findMany({ where: { shop: session.shop }, select: { widgetKey: true }, orderBy: { installedAt: "desc" } }).catch(() => []),
  ]);

  const base = {
    shop: session.shop,
    apiKey: process.env.SHOPIFY_API_KEY || "",
  };
  if (!themeBlocks) return { ...base, readable: false };

  const active = activeWidgetKeys(widgets, themeBlocks, installs.map((i) => i.widgetKey));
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
