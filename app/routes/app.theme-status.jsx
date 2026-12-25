// app/routes/app.theme-status.jsx
// Data for the dashboard's "Store setup" card (Built for Shopify 4.2.3): is the
// Trust Reviews app embed on, and which widget blocks are in the live theme.
// Loaded by the card with a fetcher after the page is up, so reading the theme
// never slows the dashboard down.
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { WIDGETS } from "../utils/widgetCatalog";
import { getThemeAppBlocks, installedWidgetKeys, showcaseAssignments } from "../utils/themeInstalls.server";
import { APP_SETTINGS, isSettingOn } from "../utils/appSettings.server";

const EMBED_HANDLE = "app-embed";
const SOCIAL_KEYS = new Set(["instagram_shopping", "instagram_feed", "instagram_stories"]);

export async function loader({ request }) {
  const { admin, session } = await authenticate.admin(request);
  const socialOn = await isSettingOn(APP_SETTINGS.socialWidgets);
  // Same list and "installed" rules as the Widgets page, so both show the same numbers.
  const widgets = WIDGETS.filter((w) => socialOn || !SOCIAL_KEYS.has(w.key));

  const themeBlocks = await getThemeAppBlocks(admin, [EMBED_HANDLE, ...WIDGETS.flatMap((w) => [w.blockHandle, w.embedHandle]).filter(Boolean)]);

  const base = {
    shop: session.shop,
    apiKey: process.env.SHOPIFY_API_KEY || "",
  };
  if (!themeBlocks) return { ...base, readable: false };

  const installs = await db.widgetInstall.findMany({ where: { shop: session.shop }, select: { widgetKey: true } }).catch(() => []);
  const active = installedWidgetKeys(widgets, themeBlocks, installs.map((i) => i.widgetKey), await showcaseAssignments(db, session.shop, themeBlocks));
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
      href: w.href || "/app/widgets",
    })),
  };
}
