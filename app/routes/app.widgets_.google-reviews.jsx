import { useState, useEffect, useRef } from "react";
import { Link, useLoaderData, useSubmit, useFetcher, useActionData, useRevalidator } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { refreshGoogleReviewsCache, connectFromMapsUrl } from "../utils/google-places.server";
import {
  listAccountsAndLocations, connectLocation, syncAllReviews, buildAuthUrl,
  disconnectGoogleBusiness, getSyncHistory, GoogleBusinessError,
} from "../utils/google-business.server";
import WidgetCustomizeShell, {
  InstallSection, ColorField, SelectField, TextFieldInput, RangeField, ToggleField, SHELL_C,
} from "../components/WidgetCustomizeShell";
import GoogleReviewsPreview, { GOOGLE_REVIEWS_STYLE_OPTIONS } from "../components/GoogleReviewsPreview";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import { useActionFeedback } from "../utils/useActionFeedback";
import LocalDate from "../components/LocalDate";
import { confirmDialog } from "../utils/dialogs";

export async function loader({ request }) {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  const isPro = await hasAdvancedAccess(shop);

  let widget = await db.googleReviewsWidget.findUnique({ where: { shop } });
  if (!widget) {
    widget = await db.googleReviewsWidget.create({ data: { shop } });
  }

  const apiKey = process.env.SHOPIFY_API_KEY || "";
  const installUrl =
    `https://${shop}/admin/themes/current/editor` +
    `?template=product&addAppBlockId=${encodeURIComponent(apiKey)}/google-reviews&target=newAppsSection`;

  const businessConnection = await db.googleBusinessConnection.findUnique({ where: { shop } });
  const fullReviewCount = await db.googleFullReview.count({ where: { shop } });
  const syncHistory = businessConnection ? await getSyncHistory(shop, 10) : [];

  // Tokens never go to the browser.
  const business = businessConnection
    ? {
        linked: Boolean(businessConnection.refreshToken),
        connected: businessConnection.connected,
        locationName: businessConnection.locationName,
        lastSyncedAt: businessConnection.lastSyncedAt,
        lastSyncError: businessConnection.lastSyncError,
      }
    : null;

  return {
    isPro, widget, installUrl, business, fullReviewCount, syncHistory,
    autoSync: Boolean(process.env.CRON_SECRET),
  };
}

export async function action({ request }) {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  const isPro = await hasAdvancedAccess(shop);
  if (!isPro) return { ok: false, message: "Google Reviews requires the Advanced plan." };

  const form = await request.formData();
  const actionType = form.get("actionType");

  if (actionType === "save") {
    const payload = {
      placeId: String(form.get("placeId") || "").trim() || null,
      style: form.get("style") || "minimal_badge",
      accentColor: form.get("accentColor") || "#1a1a1a",
      starColor: form.get("starColor") || "#FBBC05",
      backgroundColor: form.get("backgroundColor") || "#FFFFFF",
      textColor: form.get("textColor") || "#1c1b1a",
      fontFamily: form.get("fontFamily") || "inherit",
      fontSize: parseInt(form.get("fontSize")) || 14,
      headingFontSize: parseInt(form.get("headingFontSize")) || 28,
      starSize: parseInt(form.get("starSize")) || 14,
      padding: parseInt(form.get("padding")) || 0,
      margin: parseInt(form.get("margin")) || 0,
      gap: parseInt(form.get("gap")) || 0,
      borderRadius: parseInt(form.get("borderRadius")) || 0,
      borderColor: form.get("borderColor") || "#E5E5E5",
      borderWidth: parseInt(form.get("borderWidth")) || 0,
      maxWidth: parseInt(form.get("maxWidth")) || 0,
      minHeight: parseInt(form.get("minHeight")) || 0,
      showWriteReviewButton: form.get("showWriteReviewButton") === "true",
      writeReviewButtonText: form.get("writeReviewButtonText") || "Write a review on Google",
      reviewsPerPage: parseInt(form.get("reviewsPerPage")) || 5,
    };
    await db.googleReviewsWidget.upsert({
      where: { shop },
      update: payload,
      create: { shop, ...payload },
    });
    return { ok: true, message: "Settings saved." };
  }

  if (actionType === "refresh") {
    try {
      const details = await refreshGoogleReviewsCache(shop);
      return { ok: true, message: `Fetched ${details.userRatingCount} reviews, ${details.rating?.toFixed(1)}★ average.` };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  }

  // Business Profile errors are already worded for the merchant; anything
  // else is logged and replaced by a generic sentence.
  const businessError = (err) => {
    if (err instanceof GoogleBusinessError) return { ok: false, message: err.message };
    console.error("[google-reviews] business action failed:", err);
    return { ok: false, message: "Something went wrong. Please try again." };
  };

  if (actionType === "connect_start") {
    try {
      return { ok: true, authUrl: await buildAuthUrl(shop) };
    } catch (err) {
      return businessError(err);
    }
  }

  if (actionType === "list_locations") {
    try {
      const locations = await listAccountsAndLocations(shop);
      if (!locations.length) {
        return { ok: false, locations, message: "No business locations were found on this Google account." };
      }
      return { ok: true, locations };
    } catch (err) {
      return businessError(err);
    }
  }

  if (actionType === "pick_location") {
    try {
      await connectLocation(shop, {
        accountId: String(form.get("accountId") || ""),
        locationId: String(form.get("locationId") || ""),
        locationName: String(form.get("locationName") || ""),
      });
    } catch (err) {
      return businessError(err);
    }
    // Import right away so the merchant sees reviews without another click.
    try {
      const { total } = await syncAllReviews(shop, { trigger: "connect" });
      return { ok: true, message: `Location connected. Imported ${total} review(s) from Google.` };
    } catch (err) {
      return { ok: false, message: `Location connected, but the first import failed: ${businessError(err).message}` };
    }
  }

  if (actionType === "sync_business") {
    try {
      const { total, removed } = await syncAllReviews(shop, { trigger: "manual" });
      return {
        ok: true,
        message: `Synced ${total} review(s) from Google.${removed ? ` Removed ${removed} deleted on Google.` : ""}`,
      };
    } catch (err) {
      return businessError(err);
    }
  }

  if (actionType === "disconnect_business") {
    try {
      const { removedReviews } = await disconnectGoogleBusiness(shop);
      return {
        ok: true,
        message: `Google Business Profile disconnected.${removedReviews ? ` Removed ${removedReviews} imported review(s).` : ""}`,
      };
    } catch (err) {
      return businessError(err);
    }
  }

  if (actionType === "connect_url") {
    const mapsUrl = String(form.get("mapsUrl") || "").trim();
    if (!mapsUrl) return { ok: false, message: "Paste a Google Maps URL first." };
    try {
      const details = await connectFromMapsUrl(shop, mapsUrl);
      return {
        ok: true,
        placeId: details.placeId,
        message: `Connected to "${details.displayName || "your business"}" — ${details.userRatingCount} reviews, ${details.rating?.toFixed(1)}★ average.`,
      };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  }

  return null;
}

const FONT_OPTIONS = [
  { label: "Inherit from theme",  value: "inherit"              },
  { label: "Inter",               value: "'Inter', sans-serif"  },
  { label: "Georgia",             value: "Georgia, serif"       },
  { label: "Playfair Display",    value: "'Playfair Display', serif" },
];

function PaywallPage() {
  return (
    // <div style={{ textAlign: "center", padding: "60px 24px", maxWidth: 500, margin: "0 auto" }} className="tr-app-routes-app-widgets-google-reviews-div-1">
    //   <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: SHELL_C.accent, marginBottom: 14 }} className="tr-app-routes-app-widgets-google-reviews-div-2">Locked</div>
    //   <div style={{ fontSize: 22, fontWeight: 600, color: SHELL_C.text, marginBottom: 8 }} className="tr-app-routes-app-widgets-google-reviews-div-3">Google Reviews Widget — Advanced Plan</div>
    //   <div style={{ fontSize: 13.5, color: SHELL_C.muted, lineHeight: 1.75, marginBottom: 28 }} className="tr-app-routes-app-widgets-google-reviews-div-4">
    //     Pull your store's own Google rating and reviews (via your Google Business Profile) straight onto your storefront — 15 designs to choose from.
    //   </div>
    //   <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 32, textAlign: "left" }} className="tr-app-routes-app-widgets-google-reviews-div-5">
    //     {["15 widget designs", "Live Google rating & reviews", "One-click refresh", "Full color customization", "Badges, banners, carousels & more", "Works alongside your other widgets"].map((f) => (
    //       <div key={f} style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12.5, color: "#374151" }} className="tr-app-routes-app-widgets-google-reviews-div-6">
    //         <span style={{ color: "#059669", fontSize: 13, flexShrink: 0 }} className="tr-app-routes-app-widgets-google-reviews-span-7">✓</span>{f}
    //       </div>
    //     ))}
    //   </div>
    //   <Link to="/app/billing" style={{
    //     display: "inline-flex", padding: "13px 32px", borderRadius: 10, fontSize: 14, fontWeight: 600,
    //     background: SHELL_C.accent, color: "#fff", textDecoration: "none", boxShadow: "0 3px 12px rgba(81,69,229,.3)",
    //   }}>
    //     Upgrade to Advanced — $9.99/mo
    //   </Link>
    //   <div style={{ fontSize: 11.5, color: SHELL_C.muted, marginTop: 12 }} className="tr-app-routes-app-widgets-google-reviews-div-8">10-day free trial · Cancel anytime</div>
    // </div>
    <div
  style={{
    width: "100%",
    maxWidth: 620,
    margin: "0 auto",
    padding: "clamp(24px, 5vw, 42px)",
    textAlign: "center",
    background:
      "linear-gradient(145deg, #FFFFFF 0%, #F7FAFF 100%)",
    border: "1px solid #E3E3E3",
    borderRadius: 22,
    boxShadow:
      "0 16px 42px rgba(16,34,74,.08)",
    position: "relative",
    overflow: "hidden",
    fontSize: 14,
    boxSizing: "border-box",
  }}
  className="tr-app-routes-app-widgets-google-reviews-div-1 tr-google-paywall"
>
  <style>{`
    .tr-google-paywall,
    .tr-google-paywall *{
      box-sizing:border-box;
    }

    .tr-google-feature{
      transition:
        transform .16s ease,
        border-color .16s ease,
        background .16s ease,
        box-shadow .16s ease;
    }

    .tr-google-feature:hover{
      transform:translateY(-1px);
      border-color:#C3D9E8 !important;
      background:#F7FAFF !important;
      box-shadow:0 6px 16px rgba(16,34,74,.06);
    }

    .tr-google-upgrade{
      transition:
        transform .16s ease,
        box-shadow .16s ease,
        filter .16s ease;
    }

    .tr-google-upgrade:hover{
      transform:translateY(-1px);
      box-shadow:0 10px 24px rgba(16,34,74,.23) !important;
      filter:brightness(.99);
    }

    .tr-google-upgrade:active{
      transform:translateY(0);
    }

    @media(max-width:600px){
      .tr-google-paywall{
        padding:26px 18px !important;
        border-radius:18px !important;
      }

      .tr-google-feature-grid{
        grid-template-columns:1fr !important;
        gap:8px !important;
      }

      .tr-google-upgrade{
        width:100% !important;
        min-height:46px !important;
        padding:11px 16px !important;
      }

      .tr-google-paywall-title{
        font-size:22px !important;
      }
    }

    @media(max-width:380px){
      .tr-google-paywall{
        padding:22px 14px !important;
      }

      .tr-google-paywall-title{
        font-size:20px !important;
      }

      .tr-google-feature{
        padding:10px !important;
      }
    }
  `}</style>

  {/* Decorative background */}
  <div
    style={{
      position: "absolute",
      width: 210,
      height: 210,
      borderRadius: "50%",
      background: "rgba(213,230,251,.48)",
      top: -125,
      right: -75,
      pointerEvents: "none",
    }}
  />

  <div
    style={{
      position: "absolute",
      width: 130,
      height: 130,
      borderRadius: "50%",
      background: "rgba(42,116,201,.08)",
      bottom: -80,
      left: -50,
      pointerEvents: "none",
    }}
  />

  {/* Icon */}
  <div
    style={{
      width: 64,
      height: 64,
      margin: "0 auto 16px",
      borderRadius: 18,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      background:
        "linear-gradient(145deg,#EDF5FF,#DDEBF4)",
      border: "1px solid #D0E1EC",
      color: "#10224A",
      boxShadow:
        "0 9px 22px rgba(16,34,74,.09)",
      position: "relative",
      zIndex: 1,
    }}
  >
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
    >
      <path
        d="M5 5H19V16H9L5 19V5Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />

      <path
        d="M12 7.3L13 9.4L15.4 9.7L13.7 11.4L14.1 13.8L12 12.7L9.9 13.8L10.3 11.4L8.6 9.7L11 9.4L12 7.3Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  </div>

  {/* Locked badge */}
  <div
    style={{
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      padding: "5px 10px",
      borderRadius: 999,
      background: "#EDF5FF",
      border: "1px solid #E3E3E3",
      color: "#10224A",
      fontSize: 10.5,
      fontWeight: 800,
      letterSpacing: ".055em",
      textTransform: "uppercase",
      marginBottom: 11,
      position: "relative",
      zIndex: 1,
    }}
    className="tr-app-routes-app-widgets-google-reviews-div-2"
  >
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
    >
      <path
        d="M8 11V8C8 5.8 9.8 4 12 4C14.2 4 16 5.8 16 8V11"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />

      <rect
        x="6"
        y="11"
        width="12"
        height="9"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.8"
      />
    </svg>

    Locked
  </div>

  {/* Title */}
  <div
    style={{
      fontSize: "clamp(22px,3vw,28px)",
      fontWeight: 800,
      color: "#10224A",
      marginBottom: 9,
      lineHeight: 1.2,
      letterSpacing: "-.03em",
      position: "relative",
      zIndex: 1,
    }}
    className="tr-app-routes-app-widgets-google-reviews-div-3 tr-google-paywall-title"
  >
    Google Reviews Widget — Advanced Plan
  </div>

  {/* Description */}
  <div
    style={{
      fontSize: 14,
      color: "#5C5F62",
      lineHeight: 1.75,
      margin: "0 auto 24px",
      maxWidth: 520,
      position: "relative",
      zIndex: 1,
    }}
    className="tr-app-routes-app-widgets-google-reviews-div-4"
  >
    Pull your store's own Google rating and reviews (via your Google Business Profile) straight onto your storefront — 15 designs to choose from.
  </div>

  {/* Features */}
  <div
    style={{
      display: "grid",
      gridTemplateColumns: "repeat(2, minmax(0,1fr))",
      gap: 9,
      marginBottom: 26,
      textAlign: "left",
      position: "relative",
      zIndex: 1,
    }}
    className="tr-app-routes-app-widgets-google-reviews-div-5 tr-google-feature-grid"
  >
    {[
      "15 widget designs",
      "Live Google rating & reviews",
      "One-click refresh",
      "Full color customization",
      "Badges, banners, carousels & more",
      "Works alongside your other widgets",
    ].map((f) => (
      <div
        key={f}
        style={{
          display: "flex",
          gap: 9,
          alignItems: "flex-start",
          fontSize: 13,
          color: "#10224A",
          lineHeight: 1.45,
          padding: "11px 12px",
          background: "#F6FAFC",
          border: "1px solid #E0EAF1",
          borderRadius: 11,
        }}
        className="tr-app-routes-app-widgets-google-reviews-div-6 tr-google-feature"
      >
        <span
          style={{
            width: 22,
            height: 22,
            borderRadius: "50%",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            background: "#E8F4ED",
            border: "1px solid #D1E7D9",
            color: "#4F8063",
          }}
          className="tr-app-routes-app-widgets-google-reviews-span-7"
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
          >
            <path
              d="M7 12.5L10.2 15.5L17 8.5"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>

        <span
          style={{
            paddingTop: 2,
            fontWeight: 650,
          }}
        >
          {f}
        </span>
      </div>
    ))}
  </div>

  {/* CTA */}
  <Link
    to="/app/billing"
    style={{
      minHeight: 46,
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      padding: "12px 24px",
      borderRadius: 11,
      fontSize: 14,
      fontWeight: 750,
      background:
        "#303030",
      color: "#FFFFFF",
      textDecoration: "none",
      boxShadow:
        "0 8px 20px rgba(16,34,74,.2)",
      position: "relative",
      zIndex: 1,
    }}
    className="tr-google-upgrade"
  >
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
    >
      <path
        d="M12 3L14.1 8.2L20 9L15.6 12.8L16.8 18.5L12 15.6L7.2 18.5L8.4 12.8L4 9L9.9 8.2L12 3Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>

    Upgrade to Advanced — $9.99/mo
  </Link>

  <div
    style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      fontSize: 11.5,
      color: "#5C5F62",
      marginTop: 11,
      lineHeight: 1.5,
      position: "relative",
      zIndex: 1,
    }}
    className="tr-app-routes-app-widgets-google-reviews-div-8"
  >
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeWidth="1.7"
      />

      <path
        d="M8 12L10.7 14.7L16 9.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>

    10-day free trial · Cancel anytime
  </div>
</div>
  );
}

const GBP_STATUS = {
  pick:    { label: "Choose a location", tone: "warning" },
  pending: { label: "Waiting for first sync", tone: "info" },
  ok:      { label: "Healthy", tone: "success" },
  error:   { label: "Sync problem", tone: "critical" },
};
const GBP_TRIGGER = { manual: "Manual", auto: "Daily auto-sync", connect: "First import" };
const wcFlag = (on) => (on ? "" : undefined); // boolean attribute for web components

// Google Business Profile panel (Polaris web components).
function GoogleBusinessPanel({
  business, status, fullReviewCount, syncHistory, autoSync, busy, busyAction, connecting,
  locations, pickerOpen, message, onConnect, onReloadLocations, onPick, onSync,
  onChangeLocation, onCancelPicker, onDisconnect,
}) {
  const chip = GBP_STATUS[status];
  const loadingLocations = busy && busyAction === "list_locations";

  if (status === "none") {
    return (
      <s-stack gap="base">
        <s-text>
          The Place ID method below shows up to 5 reviews (a Google limit). Connect your Google Business Profile
          to import every review. After that they update automatically once a day.
        </s-text>
        <s-button variant="primary" onClick={onConnect} loading={wcFlag(connecting)} data-no-dirty="true">
          Connect Google Business Profile
        </s-button>
        <s-text color="subdued">
          Opens Google in a new tab. Sign in with the Google account that manages your business and allow access,
          then come back to this page.
        </s-text>
        {message && <s-banner tone={message.ok ? "success" : "critical"}>{message.message}</s-banner>}
      </s-stack>
    );
  }

  return (
    <s-stack gap="base">
      <s-stack direction="inline" alignItems="center" gap="small">
        <s-badge tone={chip.tone}>{chip.label}</s-badge>
        {business.connected && <s-text type="strong">{business.locationName}</s-text>}
      </s-stack>

      {business.connected && (
        <s-stack gap="small-200">
          <s-text color="subdued">
            {fullReviewCount} review(s) imported
            {business.lastSyncedAt && <> · last synced <LocalDate value={business.lastSyncedAt} /></>}
          </s-text>
          <s-text color="subdued">{autoSync ? "Auto-sync: once a day" : "Auto-sync is off. Use Sync now to update."}</s-text>
        </s-stack>
      )}

      {business.lastSyncError && <s-banner tone="critical">{business.lastSyncError}</s-banner>}

      {pickerOpen && (
        <s-stack gap="small">
          <s-text type="strong">Choose the business location to import reviews from</s-text>
          {loadingLocations ? (
            <s-stack direction="inline" gap="small" alignItems="center">
              <s-spinner accessibilityLabel="Loading" size="base" />
              <s-text color="subdued">Loading your business locations…</s-text>
            </s-stack>
          ) : locations ? (
            <s-stack gap="small">
              {locations.map((loc) => (
                <s-button key={loc.locationId} onClick={() => onPick(loc)} disabled={wcFlag(busy)} data-no-dirty="true">
                  {loc.title}
                </s-button>
              ))}
            </s-stack>
          ) : (
            <s-button onClick={onReloadLocations} disabled={wcFlag(busy)} data-no-dirty="true">Load business locations</s-button>
          )}
          {business.connected && (
            <s-button variant="tertiary" onClick={onCancelPicker} data-no-dirty="true">Cancel</s-button>
          )}
        </s-stack>
      )}

      <s-stack direction="inline" gap="small">
        {business.connected && (
          <s-button variant="primary" onClick={onSync} loading={wcFlag(busy && busyAction === "sync_business")} disabled={wcFlag(busy)} data-no-dirty="true">
            Sync now
          </s-button>
        )}
        {business.connected && !pickerOpen && (
          <s-button onClick={onChangeLocation} disabled={wcFlag(busy)} data-no-dirty="true">Change location</s-button>
        )}
        <s-button tone="critical" onClick={onDisconnect} loading={wcFlag(busy && busyAction === "disconnect_business")} disabled={wcFlag(busy)} data-no-dirty="true">
          Disconnect
        </s-button>
      </s-stack>

      {syncHistory?.length > 0 && (
        <s-stack gap="small">
          <s-text type="strong">Sync history</s-text>
          {syncHistory.map((row) => (
            <s-box key={row.id} padding="small" background="subdued" borderRadius="base">
              <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="small">
                <s-stack gap="small-200">
                  <s-text><LocalDate value={row.startedAt} /></s-text>
                  <s-text color="subdued">{GBP_TRIGGER[row.trigger] || row.trigger}</s-text>
                </s-stack>
                {row.status === "success" && (
                  <s-badge tone="success">{`${row.imported} review(s)${row.removed ? `, ${row.removed} removed` : ""}`}</s-badge>
                )}
                {row.status === "error" && <s-badge tone="critical">Failed</s-badge>}
                {row.status === "running" && <s-badge tone="info">Running</s-badge>}
              </s-stack>
              {row.status === "error" && row.error && <s-text color="subdued">{row.error}</s-text>}
            </s-box>
          ))}
        </s-stack>
      )}

      {message && <s-banner tone={message.ok ? "success" : "critical"}>{message.message}</s-banner>}
    </s-stack>
  );
}

function GoogleReviewsWidgetPageInner({ onDiscard }) {
  const { isPro, widget, installUrl, business, fullReviewCount, syncHistory, autoSync } = useLoaderData();
  const submit = useSubmit();
  const refreshFetcher = useFetcher();
  const connectFetcher = useFetcher();
  const businessFetcher = useFetcher();
  const connectBusinessFetcher = useFetcher();
  const revalidator = useRevalidator();
  const actionData = useActionData();
  const authWindowRef = useRef(null);
  const autoLoadedRef = useRef(false);
  const [showPicker, setShowPicker] = useState(false);

  const [placeId, setPlaceId] = useState(widget.placeId || "");
  const [mapsUrl, setMapsUrl] = useState("");
  const [style, setStyle] = useState(widget.style || "minimal_badge");
  const [accentColor, setAccentColor] = useState(widget.accentColor || "#1a1a1a");
  const [starColor, setStarColor] = useState(widget.starColor || "#FBBC05");
  const [backgroundColor, setBackgroundColor] = useState(widget.backgroundColor || "#FFFFFF");
  const [textColor, setTextColor] = useState(widget.textColor || "#1c1b1a");

  const [fontFamily, setFontFamily] = useState(widget.fontFamily || "inherit");
  const [fontSize, setFontSize] = useState(widget.fontSize ?? 14);
  const [headingFontSize, setHeadingFontSize] = useState(widget.headingFontSize ?? 28);
  const [starSize, setStarSize] = useState(widget.starSize ?? 14);
  const [padding, setPadding] = useState(widget.padding ?? 16);
  const [margin, setMargin] = useState(widget.margin ?? 0);
  const [gap, setGap] = useState(widget.gap ?? 12);
  const [borderRadius, setBorderRadius] = useState(widget.borderRadius ?? 10);
  const [borderColor, setBorderColor] = useState(widget.borderColor || "#E5E5E5");
  const [borderWidth, setBorderWidth] = useState(widget.borderWidth ?? 1);
  const [maxWidth, setMaxWidth] = useState(widget.maxWidth ?? 0);
  const [minHeight, setMinHeight] = useState(widget.minHeight ?? 0);
  const [showWriteReviewButton, setShowWriteReviewButton] = useState(widget.showWriteReviewButton ?? true);
  const [writeReviewButtonText, setWriteReviewButtonText] = useState(widget.writeReviewButtonText || "Write a review on Google");
  const [reviewsPerPage, setReviewsPerPage] = useState(widget.reviewsPerPage ?? 5);

  const refreshing = refreshFetcher.state !== "idle";
  const refreshMsg = refreshFetcher.data;
  const connecting = connectFetcher.state !== "idle";
  const connectMsg = connectFetcher.data;

  useEffect(() => {
    if (connectFetcher.data?.ok && connectFetcher.data.placeId) {
      setPlaceId(connectFetcher.data.placeId);
    }
  }, [connectFetcher.data]);

  useActionFeedback(actionData, { success: "Settings saved" });
  useActionFeedback(refreshFetcher.data, { success: "Reviews refreshed" });
  useActionFeedback(connectFetcher.data, { success: "Business connected" });
  useActionFeedback(businessFetcher.data, {
    success: "Done",
    silent: (r) => Boolean(r.locations) && r.ok, // just the location list, nothing was changed
  });
  useActionFeedback(connectBusinessFetcher.data, { silent: (r) => Boolean(r.authUrl) });

  // Google's consent screen can't load inside the Shopify admin iframe, so it
  // opens in a new tab. The tab is opened on the click itself (so the browser
  // doesn't block it) and pointed at Google once the server returns the URL.
  useEffect(() => {
    const data = connectBusinessFetcher.data;
    if (!data) return;
    const win = authWindowRef.current;
    if (data.authUrl) {
      if (win && !win.closed) win.location.href = data.authUrl;
      else authWindowRef.current = window.open(data.authUrl, "_blank");
    } else if (win && !win.closed) {
      win.close();
      authWindowRef.current = null;
    }
  }, [connectBusinessFetcher.data]);

  // The callback tab posts a message when it finishes; returning to this tab
  // also reloads, in case the message was missed.
  useEffect(() => {
    const reload = () => {
      if (revalidator.state === "idle") revalidator.revalidate();
    };
    const onMessage = (event) => {
      if (event.origin === window.location.origin && event.data?.type === "trust-reviews:google-business") reload();
    };
    const onFocus = () => {
      if (authWindowRef.current) {
        if (authWindowRef.current.closed) authWindowRef.current = null;
        reload();
      }
    };
    window.addEventListener("message", onMessage);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("focus", onFocus);
    };
  }, [revalidator]);

  // Google account linked but no location chosen yet: load the list straight away.
  useEffect(() => {
    if (!isPro || !business?.linked || business.connected || autoLoadedRef.current) return;
    autoLoadedRef.current = true;
    const fd = new FormData();
    fd.set("actionType", "list_locations");
    businessFetcher.submit(fd, { method: "post" });
  }, [isPro, business?.linked, business?.connected, businessFetcher]);

  // A location was picked or the profile disconnected: close the picker.
  useEffect(() => {
    const data = businessFetcher.data;
    if (data?.ok && !data.locations) setShowPicker(false);
    if (data?.ok && /disconnected/i.test(data.message || "")) autoLoadedRef.current = false;
  }, [businessFetcher.data]);

  if (!isPro) {
    return (
      <div style={{ minHeight: "100vh", background: SHELL_C.bg, fontFamily: "var(--app-font-family)" }} className="tr-app-routes-app-widgets-google-reviews-div-9">
        <PaywallPage />
      </div>
    );
  }

  const handleSave = () => {
    const fd = new FormData();
    fd.set("actionType", "save");
    fd.set("placeId", placeId);
    fd.set("style", style);
    fd.set("accentColor", accentColor);
    fd.set("starColor", starColor);
    fd.set("backgroundColor", backgroundColor);
    fd.set("textColor", textColor);
    fd.set("fontFamily", fontFamily);
    fd.set("fontSize", String(fontSize));
    fd.set("headingFontSize", String(headingFontSize));
    fd.set("starSize", String(starSize));
    fd.set("padding", String(padding));
    fd.set("margin", String(margin));
    fd.set("gap", String(gap));
    fd.set("borderRadius", String(borderRadius));
    fd.set("borderColor", borderColor);
    fd.set("borderWidth", String(borderWidth));
    fd.set("maxWidth", String(maxWidth));
    fd.set("minHeight", String(minHeight));
    fd.set("showWriteReviewButton", String(showWriteReviewButton));
    fd.set("writeReviewButtonText", writeReviewButtonText);
    fd.set("reviewsPerPage", String(reviewsPerPage));
    submit(fd, { method: "post" });
  };

  const handleRefresh = () => {
    const fd = new FormData();
    fd.set("actionType", "refresh");
    refreshFetcher.submit(fd, { method: "post" });
  };

  const handleConnectUrl = () => {
    const fd = new FormData();
    fd.set("actionType", "connect_url");
    fd.set("mapsUrl", mapsUrl);
    connectFetcher.submit(fd, { method: "post" });
  };

  const handleListLocations = () => {
    const fd = new FormData();
    fd.set("actionType", "list_locations");
    businessFetcher.submit(fd, { method: "post" });
  };

  const handleConnectBusiness = () => {
    authWindowRef.current = window.open("", "_blank");
    const fd = new FormData();
    fd.set("actionType", "connect_start");
    connectBusinessFetcher.submit(fd, { method: "post" });
  };

  const handleChangeLocation = () => {
    setShowPicker(true);
    handleListLocations();
  };

  const handleDisconnect = async () => {
    const ok = await confirmDialog(
      "Your Google access is removed and the reviews imported from Google Business Profile are deleted from the app. The storefront widget goes back to the Place ID reviews. You can connect again at any time.",
      { title: "Disconnect Google Business Profile?", confirmLabel: "Disconnect", destructive: true },
    );
    if (!ok) return;
    const fd = new FormData();
    fd.set("actionType", "disconnect_business");
    businessFetcher.submit(fd, { method: "post" });
  };

  const handlePickLocation = (loc) => {
    const fd = new FormData();
    fd.set("actionType", "pick_location");
    fd.set("accountId", loc.accountId);
    fd.set("locationId", loc.locationId);
    fd.set("locationName", loc.title);
    businessFetcher.submit(fd, { method: "post" });
  };

  const handleSyncBusiness = () => {
    const fd = new FormData();
    fd.set("actionType", "sync_business");
    businessFetcher.submit(fd, { method: "post" });
  };

  const businessBusy = businessFetcher.state !== "idle";
  const businessAction = businessFetcher.formData?.get("actionType");
  const businessMsg = businessFetcher.data;
  const businessLocations = businessMsg?.locations?.length ? businessMsg.locations : null;
  const connectingBusiness = connectBusinessFetcher.state !== "idle";
  const pickerOpen = Boolean(business?.linked) && (!business.connected || showPicker);
  const businessStatus = !business?.linked
    ? "none"
    : !business.connected
      ? "pick"
      : business.lastSyncError
        ? "error"
        : business.lastSyncedAt
          ? "ok"
          : "pending";

  return (
    <WidgetCustomizeShell
      title="Google Reviews"
      pro
      onSave={handleSave}
      onDiscard={onDiscard}
      installSection={
        <InstallSection
          description="Show your store's Google rating and reviews on the storefront."
          installUrl={installUrl}
          note="Save a Place ID below, then click Refresh to pull in your rating before installing."
        />
      }
      sections={[
        {
          key: "fullsync", label: "Google Business Profile (all reviews)",
          content: (
            <GoogleBusinessPanel
              business={business}
              status={businessStatus}
              fullReviewCount={fullReviewCount}
              syncHistory={syncHistory}
              autoSync={autoSync}
              busy={businessBusy}
              busyAction={businessAction}
              connecting={connectingBusiness}
              locations={businessLocations}
              pickerOpen={pickerOpen}
              message={businessMsg?.message ? businessMsg : null}
              onConnect={handleConnectBusiness}
              onReloadLocations={handleListLocations}
              onPick={handlePickLocation}
              onSync={handleSyncBusiness}
              onChangeLocation={handleChangeLocation}
              onCancelPicker={() => setShowPicker(false)}
              onDisconnect={handleDisconnect}
            />
          ),
        },
        {
          key: "place", label: "Google Place ID",
          content: (
            <>
              <TextFieldInput
                label="Google Maps URL"
                value={mapsUrl}
                onChange={setMapsUrl}
                placeholder="https://www.google.com/maps/place/..."
                helpText="Paste your business's Google Maps link — we'll detect the Place ID and fetch reviews in one step."
              />
              <div className="tr-app-routes-app-widgets-google-reviews-div-21">
                <button
                  onClick={handleConnectUrl} data-no-dirty="true"
                  disabled={connecting || !mapsUrl}
                  style={{
                    border: "none", borderRadius: 8, padding: "8px 16px",
                    fontSize: 12.5, fontWeight: 600, cursor: connecting || !mapsUrl ? "default" : "pointer",
                    background: SHELL_C.accent, color: SHELL_C.onAccent, opacity: !mapsUrl ? 0.5 : 1,
                  }}
                 className="tr-app-routes-app-widgets-google-reviews-button-22">
                  {connecting ? "Detecting…" : "Detect & connect"}
                </button>
                {connectMsg && (
                  <div style={{
                    marginTop: 8, fontSize: 11.5, padding: "8px 10px", borderRadius: 8,
                    background: connectMsg.ok ? "#d1fae5" : "#fee2e2",
                    color: connectMsg.ok ? "#059669" : "#dc2626",
                  }} className="tr-app-routes-app-widgets-google-reviews-div-23">
                    {connectMsg.message}
                  </div>
                )}
              </div>
              <TextFieldInput
                label="Place ID"
                value={placeId}
                onChange={setPlaceId}
                placeholder="ChIJ..."
                helpText="Auto-filled once you detect from a Maps URL, or paste one directly from Google's Place ID Finder."
              />
              <div className="tr-app-routes-app-widgets-google-reviews-div-24">
                <button
                  onClick={handleRefresh} data-no-dirty="true"
                  disabled={refreshing || !placeId}
                  style={{
                    border: "1px solid #8A8A8A", borderRadius: 8, padding: "8px 16px",
                    fontSize: 12.5, fontWeight: 600, cursor: refreshing || !placeId ? "default" : "pointer",
                    background: "#fff", color: SHELL_C.text, opacity: !placeId ? 0.5 : 1,
                  }}
                 className="tr-app-routes-app-widgets-google-reviews-button-25">
                  {refreshing ? "Refreshing…" : "Refresh reviews now"}
                </button>
                {refreshMsg && (
                  <div style={{
                    marginTop: 8, fontSize: 11.5, padding: "8px 10px", borderRadius: 8,
                    background: refreshMsg.ok ? "#d1fae5" : "#fee2e2",
                    color: refreshMsg.ok ? "#059669" : "#dc2626",
                  }} className="tr-app-routes-app-widgets-google-reviews-div-26">
                    {refreshMsg.message}
                  </div>
                )}
                {widget.lastFetchedAt && (
                  <div style={{ marginTop: 6, fontSize: 11, color: SHELL_C.muted }} className="tr-app-routes-app-widgets-google-reviews-div-27">
                    Last synced <LocalDate value={widget.lastFetchedAt} />
                  </div>
                )}
              </div>
            </>
          ),
        },
        {
          key: "style", label: "Widget design",
          content: (
            <SelectField label="Design" value={style} onChange={setStyle} options={GOOGLE_REVIEWS_STYLE_OPTIONS} />
          ),
        },
        {
          key: "colors", label: "Colors",
          content: (
            <>
              <ColorField label="Accent Color" value={accentColor} onChange={setAccentColor} />
              <ColorField label="Star Color" value={starColor} onChange={setStarColor} />
              <ColorField label="Background" value={backgroundColor} onChange={setBackgroundColor} />
              <ColorField label="Text Color" value={textColor} onChange={setTextColor} />
              <ColorField label="Border Color" value={borderColor} onChange={setBorderColor} />
            </>
          ),
        },
        {
          key: "spacing", label: "Spacing & typography",
          content: (
            <>
              <SelectField label="Font Family" value={fontFamily} onChange={setFontFamily} options={FONT_OPTIONS} />
              <RangeField label="Font Size" value={fontSize} onChange={setFontSize} min={10} max={24} unit="px" />
              <RangeField label="Heading Font Size" value={headingFontSize} onChange={setHeadingFontSize} min={16} max={64} unit="px" />
              <RangeField label="Star Size" value={starSize} onChange={setStarSize} min={8} max={32} unit="px" />
              <RangeField label="Padding" value={padding} onChange={setPadding} min={0} max={48} unit="px" />
              <RangeField label="Outer Margin" value={margin} onChange={setMargin} min={0} max={48} unit="px" />
              <RangeField label="Gap Between Elements" value={gap} onChange={setGap} min={0} max={40} unit="px" />
              <RangeField label="Border Radius" value={borderRadius} onChange={setBorderRadius} min={0} max={40} unit="px" />
              <RangeField label="Border Width" value={borderWidth} onChange={setBorderWidth} min={0} max={6} unit="px" />
              <RangeField label="Max Width (0 = auto)" value={maxWidth} onChange={setMaxWidth} min={0} max={800} step={10} unit="px" />
              <RangeField label="Min Height (0 = auto)" value={minHeight} onChange={setMinHeight} min={0} max={400} step={10} unit="px" />
            </>
          ),
        },
        {
          key: "writereview", label: "Write a review button",
          content: (
            <>
              <ToggleField label="Show 'Write a review' button" checked={showWriteReviewButton} onChange={setShowWriteReviewButton}
                helpText="Links to Google's own review page for your business — customers write it directly on Google." />
              <TextFieldInput label="Button Text" value={writeReviewButtonText} onChange={setWriteReviewButtonText} placeholder="Write a review on Google" />
              <RangeField label="Reviews Per Page (Full Wall design)" value={reviewsPerPage} onChange={setReviewsPerPage} min={1} max={5} unit="" />
            </>
          ),
        },
      ]}
      preview={
        <GoogleReviewsPreview
          style={style}
          placeId={placeId}
          colors={{ accentColor, starColor, backgroundColor, textColor }}
          spacing={{
            fontFamily, fontSize, headingFontSize, starSize, padding, margin, gap,
            borderRadius, borderColor, borderWidth, maxWidth, minHeight,
            showWriteReviewButton, writeReviewButtonText, reviewsPerPage,
          }}
          rating={widget.cachedRating}
          reviewCount={widget.cachedReviewCount}
          reviews={widget.cachedReviews}
          displayName={widget.cachedDisplayName}
        />
      }
    />
  );
}

// Discard (from the save bar) remounts the page so every field goes back to the saved values.
export default function GoogleReviewsWidgetPage() {
  const [version, setVersion] = useState(0);
  return <GoogleReviewsWidgetPageInner key={version} onDiscard={() => setVersion((v) => v + 1)} />;
}
