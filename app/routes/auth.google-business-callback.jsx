import {
  exchangeCodeForTokens,
  resolveShopFromState,
  autoConnectSingleLocation,
  syncAllReviews,
  GoogleBusinessError,
} from "../utils/google-business.server";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Page shown in the tab Google redirects back to. It tells the app tab
// (window.opener, same origin) to reload, then closes itself after a moment.
function htmlResponse({ ok, title, message, shop }) {
  const apiKey = process.env.SHOPIFY_API_KEY || "";
  const backUrl = shop && apiKey ? `https://${shop}/admin/apps/${apiKey}/app/widgets/google-reviews` : "";
  return new Response(
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${esc(title)}</title></head>
    <body style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f6f6f7;color:#202223;">
      <div style="max-width:460px;margin:80px auto;padding:32px 28px;background:#fff;border:1px solid #e1e3e5;border-radius:16px;text-align:center;">
        <div style="font-size:40px;line-height:1;margin-bottom:12px;">${ok ? "✅" : "⚠️"}</div>
        <h2 style="margin:0 0 10px;font-size:20px;">${esc(title)}</h2>
        <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#4a4a4a;">${esc(message)}</p>
        <p style="margin:0;font-size:13px;color:#6d7175;">You can close this tab and return to Trust Reviews.</p>
        ${backUrl ? `<p style="margin:18px 0 0;"><a href="${esc(backUrl)}" style="display:inline-block;padding:9px 18px;border-radius:8px;background:#303030;color:#fff;text-decoration:none;font-size:13px;font-weight:600;">Back to the app</a></p>` : ""}
      </div>
      <script>
        try { if (window.opener) window.opener.postMessage({ type: "trust-reviews:google-business", ok: ${ok ? "true" : "false"} }, window.location.origin); } catch (e) {}
        ${ok ? "setTimeout(function(){ try { window.close(); } catch (e) {} }, 2500);" : ""}
      </script>
    </body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
}

// Public route — Google redirects here with no Shopify admin session.
// Opened in a separate browser tab from the Google Reviews widget page.
export async function loader({ request }) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  if (error) {
    return htmlResponse({
      ok: false,
      title: "Not connected",
      message: error === "access_denied"
        ? "Access was not allowed on Google. Click Connect again and allow access to your Business Profile."
        : "Google could not complete the connection. Please try again.",
    });
  }
  if (!code || !state) {
    return htmlResponse({ ok: false, title: "Not connected", message: "This link is incomplete. Please start again from the app." });
  }

  let shop;
  try {
    shop = await resolveShopFromState(state);
    await exchangeCodeForTokens(shop, code);
  } catch (err) {
    if (!(err instanceof GoogleBusinessError)) console.error("[google-business-callback]", err);
    return htmlResponse({
      ok: false,
      title: "Not connected",
      shop,
      message: err instanceof GoogleBusinessError ? err.message : "Something went wrong while connecting. Please try again.",
    });
  }

  // The Google account is linked. Pick the location automatically when there
  // is only one; a failure here (e.g. API not approved yet) is shown on the
  // app page, the connection itself is kept.
  try {
    const result = await autoConnectSingleLocation(shop);
    if (result.connected) {
      syncAllReviews(shop, { trigger: "connect" }).catch(() => {});
      return htmlResponse({
        ok: true,
        shop,
        title: "Google Business Profile connected",
        message: `"${result.location.title}" is connected. Your Google reviews are being imported now.`,
      });
    }
    return htmlResponse({
      ok: true,
      shop,
      title: "Google account connected",
      message: result.locations.length
        ? "Go back to the app and choose which business location to import reviews from."
        : "No business locations were found on this Google account. Make sure it manages your Business Profile.",
    });
  } catch (err) {
    return htmlResponse({
      ok: true,
      shop,
      title: "Google account connected",
      message: `Your Google account is linked, but your business locations could not be loaded yet: ${err instanceof GoogleBusinessError ? err.message : "please try again from the app."}`,
    });
  }
}
