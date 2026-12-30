// app/routes/app.widgets_.$key.jsx
// Shared customizer for every "display a styled collection of reviews" gallery card.

import { useState } from "react";
import { useEditHistory } from "../utils/editHistory";
import { data, redirect } from "react-router";
import { useLoaderData, useSubmit, useActionData } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { isStockHeading } from "../utils/widgetTranslations.server";
import WidgetCustomizeShell, {
  InstallSection, ColorField, SelectField, RangeField, TextFieldInput, ToggleField, SHELL_C,
} from "../components/WidgetCustomizeShell";
import { HAPPY_PAGE_DEFAULTS, isUntouchedWidgetRow } from "../utils/happyPageDefaults";
import ReviewWidgetPreview from "../components/ReviewWidgetPreview";
import PolarisSelect from "../components/PolarisSelect";
import { useActionFeedback } from "../utils/useActionFeedback";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import { PRO_WIDGET_KEYS, PRO_WIDGET_STYLES } from "../utils/proWidgets";
import AdvancedPaywall from "../components/AdvancedPaywall";
import { KEY_DEFAULTS, defaultsFor, unsavedWidgetSettings } from "../utils/widgetKeyDefaults";

// Per-card defaults live in utils/widgetKeyDefaults.js (shared with the storefront).

// ── Loader ────────────────────────────────────────────────────────────────────
export async function loader({ request, params }) {
  const { session } = await authenticate.admin(request);
  const key = params.key;

  if (!KEY_DEFAULTS[key]) throw redirect("/app/widgets");

  let settings = await db.widget.findUnique({
    where: { shop_widgetKey: { shop: session.shop, widgetKey: key } },
  });

  if (!settings) {
    settings = await db.widget.create({
      data: {
        shop: session.shop, widgetKey: key,
        ...unsavedWidgetSettings(key),
        ...(key === "happy_page" ? HAPPY_PAGE_DEFAULTS : {}),
      },
    });
  } else if (key === "happy_page" && isUntouchedWidgetRow(settings)) {
    // Never saved: show (and save) the Happy Customers Page layout, not the generic defaults.
    settings = { ...settings, ...HAPPY_PAGE_DEFAULTS };
  }

  // Show a stock heading (e.g. the old French DB default) as empty, so the
  // field makes clear the storefront uses the store-language default.
  if (isStockHeading(settings.heading)) settings = { ...settings, heading: "" };

  const isPro = await hasAdvancedAccess(session.shop);
  return data({ settings, key, isPro, shop: session.shop, apiKey: process.env.SHOPIFY_API_KEY || "" });
}

// ── Action ────────────────────────────────────────────────────────────────────
export async function action({ request, params }) {
  const { session } = await authenticate.admin(request);
  const key = params.key;
  if (!KEY_DEFAULTS[key]) throw redirect("/app/widgets");

  const form = await request.formData();

  const payload = {
    defaultStyle:    form.get("defaultStyle"),
    accentColor:     form.get("accentColor"),
    starColor:          form.get("starColor") || "#F59E0B",
    starGap:            parseInt(form.get("starGap")) || 2,
    textAlign:          form.get("textAlign") || "left",
    summaryPosition:    form.get("summaryPosition") || "left",
    showWriteReviewBtn: form.get("showWriteReviewBtn") === "true",
    heading:         form.get("heading"),
    showHeading:     form.get("showHeading") !== "false",
    contentFilter:   form.get("contentFilter") || "all",

    fontFamily:      form.get("fontFamily"),
    headingSize:     parseInt(form.get("headingSize"))  || 32,
    reviewSize:      parseInt(form.get("reviewSize"))   || 16,
    metaSize:        parseInt(form.get("metaSize"))     || 13,

    backgroundColor: form.get("backgroundColor"),
    cardBackground:  form.get("cardBackground"),
    textColor:       form.get("textColor"),
    borderColor:     form.get("borderColor"),
    mutedTextColor:  form.get("mutedTextColor") || "#6B6B6B",
    headingColor:    form.get("headingColor")   || "#333333",
    writeBtnColor:   form.get("writeBtnColor")  || "#333333",

    showVerified:    form.get("showVerified")  === "true",
    showAvatar:      form.get("showAvatar")    === "true",
    showDate:        form.get("showDate")      === "true",
    showHelpfulVoting: form.get("showHelpfulVoting") === "true",

    maxReviews:      parseInt(form.get("maxReviews"))   || 6,
    columns:         parseInt(form.get("columns"))      || 3,
    tabletColumns:   parseInt(form.get("tabletColumns"))|| 2,
    mobileColumns:   parseInt(form.get("mobileColumns"))|| 1,

    paddingTop:      parseInt(form.get("paddingTop"))   || 40,
    paddingBottom:   parseInt(form.get("paddingBottom"))|| 40,
    cardPadding:     parseInt(form.get("cardPadding"))  || 16,
    cardGap:         parseInt(form.get("cardGap"))      || 16,

    borderRadius:    parseInt(form.get("borderRadius")) || 10,
    showShadow:      form.get("showShadow")    === "true",

    autoplay:        form.get("autoplay")      === "true",
    autoplaySpeed:   parseInt(form.get("autoplaySpeed"))|| 3000,
    slidesPerView:   Math.min(Math.max(parseInt(form.get("slidesPerView")) || 1, 1), 3),
    showArrows:      form.get("showArrows")    === "true",
    showDots:        form.get("showDots")      === "true",

    popupEnabled:    form.get("popupEnabled")  === "true",
    popupDelay:      parseInt(form.get("popupDelay"))   || 5000,

    minRating:       Math.min(Math.max(parseInt(form.get("minRating")) || 1, 1), 5),
    perPage:         Math.min(Math.max(parseInt(form.get("perPage")) || 5, 1), 50),
    floatingSide:    form.get("floatingSide") === "right" ? "right" : "left",
  };

  // Pro widgets / Pro designs need the Advanced plan (utils/proWidgets.js).
  if ((PRO_WIDGET_KEYS.has(key) || PRO_WIDGET_STYLES.has(payload.defaultStyle)) && !(await hasAdvancedAccess(session.shop))) {
    return data({ ok: false, error: "This design needs the Advanced plan." }, { status: 403 });
  }

  await db.widget.upsert({
    where:  { shop_widgetKey: { shop: session.shop, widgetKey: key } },
    create: { shop: session.shop, widgetKey: key, ...payload },
    update: payload,
  });

  return data({ ok: true, saved: true });
}

const STYLE_OPTIONS = [
  // "Clean" designs, drawn by extensions/product-review/assets/trust-layouts.js.
  { label: "Clean: Rating Summary + List", value: "trl_summary_list" },
  { label: "Clean: One Review at a Time",  value: "trl_single" },
  { label: "Clean: 3D Cards Slider",       value: "trl_cards_3d" },
  { label: "Clean: Review Cards Slider",   value: "trl_slider" },
  { label: "Clean: Customer Quotes Slider", value: "trl_quote_cards" },
  { label: "Clean: Big Quote Slider",      value: "trl_big_quote" },
  { label: "Clean: Review Highlights",     value: "trl_highlights" },
  { label: "Clean: Reviews Grid",          value: "trl_grid" },
  { label: "Clean: Simple List",           value: "trl_list" },
  { label: "Clean: Customer Photos Wall",  value: "trl_photos" },
  { label: "Clean: Pop-up",                value: "trl_popup" },
  { label: "Clean: Side Tab",              value: "trl_side_tab" },
  { label: "Dark Grid",             value: "dark_grid"    },
  { label: "Minimal Grid",          value: "minimal_grid" },
  { label: "Slider",                value: "slider"       },
  { label: "Star Summary + Grid",   value: "star_summary" },
  { label: "Accent Wall",           value: "accent_wall"  },
  { label: "Review List",           value: "list_view"    },
  { label: "Editorial / Magazine",  value: "editorial"    },
  { label: "Horizontal Scroll",     value: "scroll_strip" },
  { label: "Popup Widget",          value: "popup"        },
  { label: "Badge Strip",           value: "badge_strip"  },
  { label: "Quote Fade",            value: "quote_fade"   },
  { label: "Masonry Wall",          value: "masonry_wall" },
  { label: "Classic List",          value: "classic_list"  },
  { label: "Summary + List",        value: "summary_side"  },
  { label: "Snippet Rotator",       value: "snippet_rotator" },
  { label: "Compact Rows",          value: "compact_rows" },
  { label: "Insta Stories",         value: "insta_stories" },
  { label: "Insta Reels",           value: "insta_reels" },
  { label: "Insta Reels Carousel",  value: "insta_carousel" },
  { label: "Insta Social Mix",      value: "insta_mosaic" },
  { label: "Insta Phone Showcase",  value: "insta_phone" },
  { label: "Insta Swipe Deck",      value: "insta_stack" },
  { label: "Hero Quote Carousel",   value: "hero_quote" },
  { label: "Coverflow Carousel",    value: "coverflow" },
  { label: "Split Media Carousel",  value: "split_media" },
  { label: "Infinite Marquee",      value: "marquee" },
  { label: "Bubble Testimonials",   value: "bubble_carousel" },
  { label: "Center Focus Carousel", value: "center_carousel" },
  { label: "Spotlight Slider",      value: "spotlight_slider" },
  { label: "Floating Tab",          value: "floating_tab" },
  { label: "Trust Medals",          value: "trust_medals" },
  { label: "Verified Counter",      value: "verified_counter" },
  { label: "All Reviews Counter",   value: "all_reviews_counter" },
];

const FONT_OPTIONS = [
  { label: "Inherit from theme",  value: "inherit"              },
  { label: "Inter",               value: "'Inter', sans-serif"  },
  { label: "Playfair Display",    value: "'Playfair Display', serif" },
  { label: "Roboto",              value: "'Roboto', sans-serif" },
  { label: "Lato",                value: "'Lato', sans-serif"   },
  { label: "Montserrat",          value: "'Montserrat', sans-serif" },
  { label: "Georgia",             value: "Georgia, serif"       },
];

function ModalPreview({ accentColor, starColor }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="tr-app-routes-app-widgets-key-div-1">
      <div style={{ fontSize: 11, fontWeight: 600, color: '#6b6b6b', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12 }} className="tr-app-routes-app-widgets-key-div-2">Write a Review Modal</div>

      {!open ? (
        <button
          onClick={() => setOpen(true)}
          style={{ padding: '10px 22px', background: accentColor, border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 600, color: '#fff', cursor: 'pointer' }}
         className="tr-app-routes-app-widgets-key-button-3">
          Write a Review
        </button>
      ) : (
      <div style={{ background: '#fff', borderRadius: 14, padding: '22px 22px 18px', maxWidth: 500, border: '1px solid #e4e4e4', boxShadow: '0 8px 32px rgba(0,0,0,.1)' }} className="tr-app-routes-app-widgets-key-div-4">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }} className="tr-app-routes-app-widgets-key-div-5">
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: accentColor }} className="tr-app-routes-app-widgets-key-h3-6">Write a Review</h3>
          <span onClick={() => setOpen(false)} style={{ fontSize: 18, color: '#6b6b6b', cursor: 'pointer' }} className="tr-app-routes-app-widgets-key-span-7">✕</span>
        </div>
        <div style={{ marginBottom: 13 }} className="tr-app-routes-app-widgets-key-div-8">
          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6, color: '#333' }} className="tr-app-routes-app-widgets-key-label-9">Your Rating <span style={{ color: '#a5423b' }} className="tr-app-routes-app-widgets-key-span-10">*</span></label>
          <div style={{ display: 'flex', gap: 5 }} className="tr-app-routes-app-widgets-key-div-11">
            {[1,2,3,4,5].map(i => <span key={i} style={{ fontSize: 24, color: i <= 4 ? (starColor || accentColor) : '#ddd', cursor: 'pointer' }} className="tr-app-routes-app-widgets-key-span-12">★</span>)}
          </div>
        </div>
        <div style={{ marginBottom: 11 }} className="tr-app-routes-app-widgets-key-div-13">
          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5, color: '#333' }} className="tr-app-routes-app-widgets-key-label-14">Review title</label>
          <input readOnly placeholder="Summarize your experience..." style={{ width: '100%', padding: '8px 10px', border: '1px solid #ddd', borderRadius: 7, fontSize: 13, boxSizing: 'border-box', background: '#fafafa' }}  className="tr-app-routes-app-widgets-key-input-15"/>
        </div>
        <div style={{ marginBottom: 11 }} className="tr-app-routes-app-widgets-key-div-16">
          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5, color: '#333' }} className="tr-app-routes-app-widgets-key-label-17">Your review <span style={{ color: '#a5423b' }} className="tr-app-routes-app-widgets-key-span-18">*</span></label>
          <textarea readOnly placeholder="Share your experience..." rows={3} style={{ width: '100%', padding: '8px 10px', border: '1px solid #ddd', borderRadius: 7, fontSize: 13, boxSizing: 'border-box', resize: 'none', background: '#fafafa' }}  className="tr-app-routes-app-widgets-key-textarea-19"/>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 15 }} className="tr-app-routes-app-widgets-key-div-20">
          <div className="tr-app-routes-app-widgets-key-div-21">
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5, color: '#333' }} className="tr-app-routes-app-widgets-key-label-22">Your name <span style={{ color: '#a5423b' }} className="tr-app-routes-app-widgets-key-span-23">*</span></label>
            <input readOnly placeholder="Name" style={{ width: '100%', padding: '8px 10px', border: '1px solid #ddd', borderRadius: 7, fontSize: 13, boxSizing: 'border-box', background: '#fafafa' }}  className="tr-app-routes-app-widgets-key-input-24"/>
          </div>
          <div className="tr-app-routes-app-widgets-key-div-25">
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5, color: '#333' }} className="tr-app-routes-app-widgets-key-label-26">Email <span style={{ color: '#a5423b' }} className="tr-app-routes-app-widgets-key-span-27">*</span></label>
            <input readOnly placeholder="Email" style={{ width: '100%', padding: '8px 10px', border: '1px solid #ddd', borderRadius: 7, fontSize: 13, boxSizing: 'border-box', background: '#fafafa' }}  className="tr-app-routes-app-widgets-key-input-28"/>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }} className="tr-app-routes-app-widgets-key-div-29">
          <button onClick={() => setOpen(false)} style={{ padding: '9px 20px', background: '#f5f5f5', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer', color: '#333' }} className="tr-app-routes-app-widgets-key-button-30">Cancel</button>
          <button onClick={() => setOpen(false)} style={{ padding: '9px 24px', background: accentColor, border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer', color: '#fff' }} className="tr-app-routes-app-widgets-key-button-31">Submit Review</button>
        </div>
      </div>
      )}
    </div>
  );
}

const CONTENT_FILTER_OPTIONS = [
  { label: "All reviews",          value: "all"   },
  { label: "Only reviews w/ video", value: "video" },
  { label: "Only reviews w/ photo", value: "photo" },
];

const COL_OPTIONS = [
  { label: "1", value: "1" }, { label: "2", value: "2" }, { label: "3", value: "3" }, { label: "4", value: "4" },
];
const COL_OPTIONS_WIDE = [...COL_OPTIONS, { label: "5", value: "5" }, { label: "6", value: "6" }];

// Which settings each design actually uses on the storefront (worked out from
// extensions/product-review/assets/reviews-widget.js + .css), so the page only
// shows options that change something. Widget background, font, padding,
// heading and "Reviews to include" apply to every design and are always shown.
// Keep in sync when a design starts or stops using a setting.
const GRID_FIELDS = ["accent", "starGap", "cardBg", "text", "muted", "border", "reviewSize", "metaSize", "maxRev", "columns", "verified", "avatar", "date", "cardPadding", "cardGap", "radius", "shadow"];
const without = (list, ...drop) => list.filter((f) => !drop.includes(f));
const CAROUSEL_ALL = [...GRID_FIELDS, "star", "autoplay", "arrows", "dots"];
const TRL_FIELDS = ["star", "cardBg", "text", "muted", "border", "radius", "maxRev", "verified", "date", "minRating"];
const STYLE_FIELDS = {
  dark_grid:        without(GRID_FIELDS, "cardBg", "text", "muted"),   // dark cards + light text are built in
  minimal_grid:     without(GRID_FIELDS, "radius", "shadow", "border"), // flat cards with an accent top line
  accent_wall:      without(GRID_FIELDS, "cardBg", "text", "muted", "border"), // cards filled with the accent color
  list_view:        without(GRID_FIELDS, "columns"),
  editorial:        without(GRID_FIELDS, "columns", "radius"),
  masonry_wall:     GRID_FIELDS,
  // Happy Customers Page: maxRev = reviews per page / per "Show more"; columns = desktop columns.
  happy_page:       ["star", "cardBg", "text", "muted", "border", "reviewSize", "metaSize", "maxRev", "columns", "verified", "date", "cardPadding", "cardGap", "radius", "shadow"],
  popup:            [...GRID_FIELDS, "popup"],
  trust_medals:     GRID_FIELDS,
  verified_counter: GRID_FIELDS,
  all_reviews_counter: GRID_FIELDS,
  star_summary:     GRID_FIELDS,
  floating_tab:     GRID_FIELDS,
  slider:           CAROUSEL_ALL,
  scroll_strip:     CAROUSEL_ALL,
  center_carousel:  CAROUSEL_ALL,
  bubble_carousel:  without(CAROUSEL_ALL, "avatar"),
  coverflow:        without(CAROUSEL_ALL, "star", "columns"),
  snippet_rotator:  without(CAROUSEL_ALL, "star", "columns", "arrows"),
  spotlight_slider: ["accent", "star", "cardBg", "text", "muted", "border", "reviewSize", "metaSize", "maxRev", "verified", "cardGap", "radius", "shadow", "autoplay", "arrows", "slidesPerView"],
  hero_quote:       ["accent", "maxRev", "radius", "autoplay", "arrows", "dots"],
  split_media:      ["accent", "cardBg", "text", "border", "maxRev", "radius", "autoplay", "arrows", "dots"],
  quote_fade:       ["accent", "starGap", "text", "reviewSize", "metaSize", "maxRev", "autoplay", "arrows", "dots"],
  marquee:          ["accent", "star", "cardBg", "text", "muted", "border", "reviewSize", "metaSize", "maxRev", "cardGap", "radius", "shadow"],
  badge_strip:      ["accent", "cardBg", "border", "maxRev", "radius", "shadow"],
  compact_rows:     ["star", "starGap", "text", "muted", "border", "reviewSize", "metaSize", "maxRev", "verified", "date"],
  insta_stories:    ["accent", "text", "maxRev", "autoplay"],
  insta_reels:      ["accent", "maxRev", "radius", "autoplay"],
  insta_carousel:   ["accent", "star", "text", "reviewSize", "maxRev", "cardGap", "radius", "shadow", "arrows"],
  insta_mosaic:     ["accent", "star", "cardBg", "text", "border", "reviewSize", "maxRev", "cardGap", "radius", "shadow"],
  insta_phone:      ["accent", "star", "cardBg", "text", "muted", "border", "maxRev", "radius", "autoplay"],
  insta_stack:      ["accent", "star", "cardBg", "text", "muted", "border", "reviewSize", "maxRev", "radius"],
  // These two have their own option sections below; only the extras live here.
  classic_list:     ["accent", "star", "starGap", "text", "muted", "border"],
  summary_side:     ["accent", "text", "muted", "border", "metaSize"],
  // Clean designs (trust-layouts.js).
  trl_summary_list: [...TRL_FIELDS, "perPage"],
  trl_single:       TRL_FIELDS,
  trl_cards_3d:     TRL_FIELDS,
  trl_slider:       [...TRL_FIELDS, "columns"],
  trl_quote_cards:  [...TRL_FIELDS, "columns", "accent"],
  trl_big_quote:    [...TRL_FIELDS, "accent"],
  trl_highlights:   [...TRL_FIELDS, "columns"],
  trl_grid:         [...TRL_FIELDS, "columns"],
  trl_list:         [...TRL_FIELDS, "perPage"],
  trl_photos:       [...TRL_FIELDS, "columns"],
  trl_popup:        [...TRL_FIELDS, "side"],
  trl_side_tab:     [...TRL_FIELDS, "side", "perPage"],
};

// Editor values from a saved Widget row. Fallbacks match the Prisma
// defaults, so the same function gives the factory settings for Reset.
function editorValues(settings) {
  return {
    style: settings.defaultStyle ?? "dark_grid",
    accentColor: settings.accentColor ?? "#6B1A2C",
    starColor: settings.starColor ?? "#F59E0B",
    starGap: settings.starGap ?? 2,
    textAlign: settings.textAlign ?? "left",
    summaryPosition: settings.summaryPosition ?? "left",
    showWriteReviewBtn: settings.showWriteReviewBtn ?? false,
    showHelpfulVoting: settings.showHelpfulVoting ?? true,
    heading: settings.heading ?? "",
    showHeading: settings.showHeading ?? true,
    contentFilter: settings.contentFilter ?? "all",
    fontFamily: settings.fontFamily ?? "inherit",
    headingSize: settings.headingSize ?? 32,
    reviewSize: settings.reviewSize ?? 16,
    metaSize: settings.metaSize ?? 13,
    bgColor: settings.backgroundColor ?? "#FFFFFF",
    cardBg: settings.cardBackground ?? "#FFFFFF",
    textColor: settings.textColor ?? "#333333",
    borderCol: settings.borderColor ?? "#E5E5E5",
    mutedTextColor: !settings.mutedTextColor || settings.mutedTextColor.toLowerCase() === "#888888" ? "#6B6B6B" : settings.mutedTextColor,
    headingColor: settings.headingColor ?? "#333333",
    writeBtnColor: settings.writeBtnColor ?? "#333333",
    verified: settings.showVerified ?? true,
    avatar: settings.showAvatar ?? true,
    date: settings.showDate ?? true,
    shadow: settings.showShadow ?? true,
    maxRev: settings.maxReviews ?? 6,
    columns: String(settings.columns ?? 3),
    paddingTop: settings.paddingTop ?? 40,
    paddingBottom: settings.paddingBottom ?? 40,
    cardPadding: settings.cardPadding ?? 16,
    cardGap: settings.cardGap ?? 16,
    borderRadius: settings.borderRadius ?? 10,
    autoplay: settings.autoplay ?? true,
    slidesPerView: settings.slidesPerView ?? 1,
    showArrows: settings.showArrows ?? true,
    showDots: settings.showDots ?? true,
    popupEnabled: settings.popupEnabled ?? false,
    minRating: settings.minRating ?? 1,
    perPage: settings.perPage ?? 5,
    floatingSide: settings.floatingSide ?? "left",
  };
}

// Settings a newly created widget of this key starts with (see the loader).
function factorySettings(key) {
  const d = defaultsFor(key);
  return {
    defaultStyle: d.defaultStyle, contentFilter: d.contentFilter,
    ...(d.columns ? { columns: d.columns } : {}),
    ...(d.maxReviews ? { maxReviews: d.maxReviews } : {}),
    ...(d.look || {}),
    ...(key === "happy_page" ? HAPPY_PAGE_DEFAULTS : {}),
  };
}

function WidgetCustomizePageInner({ onDiscard }) {
  const { settings, key, shop, apiKey, isPro } = useLoaderData();
  const submit = useSubmit();
  const actionData = useActionData();
  useActionFeedback(actionData, { success: "Settings saved" });
  const meta = defaultsFor(key);

  const initial = editorValues(settings);
  const [style, setStyle] = useState(initial.style);
  const [accentColor, setAccentColor] = useState(initial.accentColor);
  const [starColor, setStarColor] = useState(initial.starColor);
  const [starGap, setStarGap] = useState(initial.starGap);
  const [textAlign, setTextAlign] = useState(initial.textAlign);
  const [summaryPosition, setSummaryPosition] = useState(initial.summaryPosition);
  const [showWriteReviewBtn, setShowWriteReviewBtn] = useState(initial.showWriteReviewBtn);
  const [showHelpfulVoting, setShowHelpfulVoting] = useState(initial.showHelpfulVoting);
  const [heading, setHeading] = useState(initial.heading);
  const [showHeading, setShowHeading] = useState(initial.showHeading);
  const [contentFilter, setContentFilter] = useState(initial.contentFilter);
  const [fontFamily, setFontFamily] = useState(initial.fontFamily);
  const [headingSize, setHeadingSize] = useState(initial.headingSize);
  const [reviewSize, setReviewSize] = useState(initial.reviewSize);
  const [metaSize, setMetaSize] = useState(initial.metaSize);
  const [bgColor, setBgColor] = useState(initial.bgColor);
  const [cardBg, setCardBg] = useState(initial.cardBg);
  const [textColor, setTextColor] = useState(initial.textColor);
  const [borderCol, setBorderCol] = useState(initial.borderCol);
  const [mutedTextColor, setMutedTextColor] = useState(initial.mutedTextColor);
  const [headingColor, setHeadingColor] = useState(initial.headingColor);
  const [writeBtnColor, setWriteBtnColor] = useState(initial.writeBtnColor);
  const [verified, setVerified] = useState(initial.verified);
  const [avatar, setAvatar] = useState(initial.avatar);
  const [date, setDate] = useState(initial.date);
  const [shadow, setShadow] = useState(initial.shadow);
  const [maxRev, setMaxRev] = useState(initial.maxRev);
  const [columns, setColumns] = useState(initial.columns);
  const [paddingTop, setPaddingTop] = useState(initial.paddingTop);
  const [paddingBottom, setPaddingBottom] = useState(initial.paddingBottom);
  const [cardPadding, setCardPadding] = useState(initial.cardPadding);
  const [cardGap, setCardGap] = useState(initial.cardGap);
  const [borderRadius, setBorderRadius] = useState(initial.borderRadius);
  const [autoplay, setAutoplay] = useState(initial.autoplay);
  const [slidesPerView, setSlidesPerView] = useState(initial.slidesPerView);
  const [showArrows, setShowArrows] = useState(initial.showArrows);
  const [showDots, setShowDots] = useState(initial.showDots);
  const [popupEnabled, setPopupEnabled] = useState(initial.popupEnabled);
  const [minRating, setMinRating] = useState(initial.minRating);
  const [perPage, setPerPage] = useState(initial.perPage);
  const [floatingSide, setFloatingSide] = useState(initial.floatingSide);

  // Undo / redo / reset (toolbar above the preview).
  const editorSetters = {
    style: setStyle,
    accentColor: setAccentColor,
    starColor: setStarColor,
    starGap: setStarGap,
    textAlign: setTextAlign,
    summaryPosition: setSummaryPosition,
    showWriteReviewBtn: setShowWriteReviewBtn,
    showHelpfulVoting: setShowHelpfulVoting,
    heading: setHeading,
    showHeading: setShowHeading,
    contentFilter: setContentFilter,
    fontFamily: setFontFamily,
    headingSize: setHeadingSize,
    reviewSize: setReviewSize,
    metaSize: setMetaSize,
    bgColor: setBgColor,
    cardBg: setCardBg,
    textColor: setTextColor,
    borderCol: setBorderCol,
    mutedTextColor: setMutedTextColor,
    headingColor: setHeadingColor,
    writeBtnColor: setWriteBtnColor,
    verified: setVerified,
    avatar: setAvatar,
    date: setDate,
    shadow: setShadow,
    maxRev: setMaxRev,
    columns: setColumns,
    paddingTop: setPaddingTop,
    paddingBottom: setPaddingBottom,
    cardPadding: setCardPadding,
    cardGap: setCardGap,
    borderRadius: setBorderRadius,
    autoplay: setAutoplay,
    slidesPerView: setSlidesPerView,
    showArrows: setShowArrows,
    showDots: setShowDots,
    popupEnabled: setPopupEnabled,
    minRating: setMinRating,
    perPage: setPerPage,
    floatingSide: setFloatingSide,
  };
  const editorState = {
    style, accentColor, starColor, starGap, textAlign, summaryPosition, showWriteReviewBtn, showHelpfulVoting, heading, showHeading, contentFilter, fontFamily, headingSize, reviewSize, metaSize, bgColor, cardBg, textColor, borderCol, mutedTextColor, headingColor, writeBtnColor, verified, avatar, date, shadow, maxRev, columns, paddingTop, paddingBottom, cardPadding, cardGap, borderRadius, autoplay, slidesPerView, showArrows, showDots, popupEnabled, minRating, perPage, floatingSide,
  };
  const applyEditorValues = (snapshot) => {
    for (const [name, value] of Object.entries(snapshot)) editorSetters[name]?.(value);
  };
  const history = useEditHistory(editorState, applyEditorValues);
  const resetToDefaults = () => history.reset(editorValues(factorySettings(key)));


  const isInstaStories = style === "insta_stories" || style === "insta_reels" || style === "insta_phone";
  const isPopup        = style === "popup";
  const isClassicList  = style === "classic_list";
  const isSummarySide  = style === "summary_side";
  const has = (field) => (STYLE_FIELDS[style] || CAROUSEL_ALL).includes(field);
  const ownSection = isClassicList || isSummarySide; // padding etc. live in their own section

  const handleSave = () => {
    const fd = new FormData();
    fd.set("defaultStyle", style);
    fd.set("accentColor", accentColor);
    fd.set("starColor", starColor);
    fd.set("starGap", String(starGap));
    fd.set("textAlign", textAlign);
    fd.set("summaryPosition", summaryPosition);
    fd.set("showWriteReviewBtn", String(showWriteReviewBtn));
    fd.set("showHelpfulVoting", String(showHelpfulVoting));
    fd.set("heading", heading);
    fd.set("showHeading", String(showHeading));
    fd.set("contentFilter", contentFilter);
    fd.set("fontFamily", fontFamily);
    fd.set("headingSize", String(headingSize));
    fd.set("reviewSize", String(reviewSize));
    fd.set("metaSize", String(metaSize));
    fd.set("backgroundColor", bgColor);
    fd.set("cardBackground", cardBg);
    fd.set("textColor", textColor);
    fd.set("borderColor", borderCol);
    fd.set("mutedTextColor", mutedTextColor);
    fd.set("headingColor", headingColor);
    fd.set("writeBtnColor", writeBtnColor);
    fd.set("showVerified", String(verified));
    fd.set("showAvatar", String(avatar));
    fd.set("showDate", String(date));
    fd.set("showShadow", String(shadow));
    fd.set("maxReviews", String(maxRev));
    fd.set("columns", columns);
    fd.set("tabletColumns", "2");
    fd.set("mobileColumns", "1");
    fd.set("paddingTop", String(paddingTop));
    fd.set("paddingBottom", String(paddingBottom));
    fd.set("cardPadding", String(cardPadding));
    fd.set("cardGap", String(cardGap));
    fd.set("borderRadius", String(borderRadius));
    fd.set("autoplay", String(autoplay));
    fd.set("autoplaySpeed", "3000");
    fd.set("slidesPerView", String(slidesPerView));
    fd.set("showArrows", String(showArrows));
    fd.set("showDots", String(showDots));
    fd.set("popupEnabled", String(popupEnabled));
    fd.set("popupDelay", "5000");
    fd.set("minRating", String(minRating));
    fd.set("perPage", String(perPage));
    fd.set("floatingSide", floatingSide);
    submit(fd, { method: "post" });
  };

  const previewSettings = {
    accentColor, starColor, starGap, textAlign, summaryPosition, showWriteReviewBtn, showHelpfulVoting,
    backgroundColor: bgColor, cardBackground: cardBg, textColor, borderColor: borderCol,
    mutedTextColor, headingColor, writeBtnColor, showHeading,
    fontFamily, headingSize, reviewSize, metaSize,
    showVerified: verified, showAvatar: avatar, showDate: date, showShadow: shadow,
    maxReviews: maxRev, columns: Number(columns),
    showArrows, showDots, autoplay, slidesPerView,
    paddingTop, paddingBottom, cardPadding, cardGap, borderRadius,
    minRating, perPage, floatingSide,
  };

  // Same endpoint the widgets gallery uses: stamps this widget as "just
  // installed" so the new theme block (Saved widget = Auto) claims it.
  const recordInstall = () => {
    const fd = new FormData();
    fd.set("widgetKey", key);
    fetch("/app/widgets", { method: "POST", body: fd }).catch(() => {});
  };

  const installUrl =
    `https://${shop}/admin/themes/current/editor` +
    `?template=${meta.template || "product"}&addAppBlockId=${encodeURIComponent(apiKey)}/${encodeURIComponent(meta.blockHandle)}` +
    `&target=newAppsSection`;

  return (
    <WidgetCustomizeShell
      title={meta.label}
      pro={PRO_WIDGET_KEYS.has(key)}
      onSave={handleSave}
      onDiscard={onDiscard}
      history={history}
      onResetDefaults={resetToDefaults}
      installSection={
        <InstallSection
          description={meta.template === "page" ? `Add the ${meta.label} block to a page of its own (Online Store → Pages, e.g. "Happy customers").` : `Add the ${meta.label} block to your product pages.`}
          installUrl={installUrl}
          onInstall={recordInstall}
          note={meta.blockHandle === "reviews-widget"
            ? `The block opens in Theme Editor already showing "${meta.label}" — just click Save there.`
            : null}
        />
      }
      sections={[
        {
          key: "style", label: "Color and styling",
          content: (
            <>
              {key !== "happy_page" && (
                <SelectField
                  label="Widget Design"
                  value={style}
                  onChange={setStyle}
                  options={STYLE_OPTIONS.map((o) => (PRO_WIDGET_STYLES.has(o.value)
                    ? { ...o, label: `${o.label} (Advanced)`, disabled: !isPro && o.value !== style }
                    : o))}
                  helpText={isPro ? undefined : "Designs marked (Advanced) need the Advanced plan."}
                />
              )}
              {has("accent") && <ColorField label="Accent Color" value={accentColor} onChange={setAccentColor} />}
              {has("star") && <ColorField label="Star Color" value={starColor} onChange={setStarColor} />}
              {has("starGap") && <RangeField label="Gap Between Stars" value={starGap} onChange={setStarGap} min={0} max={12} step={1} unit="px" />}
              <ColorField label="Widget Background" value={bgColor} onChange={setBgColor} />
              {has("cardBg") && <ColorField label="Card Background" value={cardBg} onChange={setCardBg} />}
              {has("text") && <ColorField label="Text Color" value={textColor} onChange={setTextColor} />}
              {has("muted") && (
                <ColorField label="Muted Text Color" value={mutedTextColor} onChange={setMutedTextColor}
                  helpText="Dates, review counts, and other secondary text" />
              )}
              {has("border") && <ColorField label="Border Color" value={borderCol} onChange={setBorderCol} />}
              <SelectField label="Font Family" value={fontFamily} onChange={setFontFamily} options={FONT_OPTIONS} />
            </>
          ),
        },
        {
          key: "header", label: "Heading",
          content: (
            <>
              <ToggleField label="Show heading" checked={showHeading} onChange={setShowHeading}
                helpText="Turn off to hide the “What our customers say” title above the reviews" />
              {showHeading && (
                <>
                  <TextFieldInput label="Heading text" value={heading} onChange={setHeading} placeholder="Auto — “What our customers say” in your store's language" />
                  <ColorField label="Heading Color" value={headingColor} onChange={setHeadingColor} />
                  <RangeField label="Heading Size" value={headingSize} onChange={setHeadingSize} min={18} max={56} unit="px" />
                </>
              )}
            </>
          ),
        },
        ...(has("reviewSize") || has("metaSize") ? [{
          key: "textsize", label: "Text size",
          content: (
            <>
              {has("reviewSize") && <RangeField label="Review Text Size" value={reviewSize} onChange={setReviewSize} min={12} max={24} unit="px" />}
              {has("metaSize") && <RangeField label="Meta / Name Size" value={metaSize} onChange={setMetaSize} min={10} max={20} unit="px" />}
            </>
          ),
        }] : []),
        {
          key: "reviews", label: "Reviews section",
          content: (
            <>
              <SelectField label="Reviews to include" value={contentFilter} onChange={setContentFilter} options={CONTENT_FILTER_OPTIONS} />
              {has("maxRev") && (key === "happy_page"
                ? <RangeField label="Reviews per page" value={maxRev} onChange={setMaxRev} min={6} max={30} />
                : <RangeField label="Max Reviews to Show" value={maxRev} onChange={setMaxRev} min={2} max={20} />)}
              {has("columns") && <SelectField label="Desktop Columns" value={columns} onChange={setColumns} options={key === "happy_page" ? COL_OPTIONS_WIDE : COL_OPTIONS} />}
              {has("verified") && <ToggleField label="Show verified badge" checked={verified} onChange={setVerified} />}
              {has("avatar") && <ToggleField label="Show reviewer avatar" checked={avatar} onChange={setAvatar} />}
              {has("date") && <ToggleField label="Show review date" checked={date} onChange={setDate} />}
            </>
          ),
        },
        ...(isSummarySide ? [{
          key: "summarylayout", label: "Summary Layout",
          content: (
            <>
              <SelectField
                label="Summary Panel Position"
                value={summaryPosition}
                onChange={setSummaryPosition}
                options={[
                  { label: "Left  — summary beside reviews",   value: "left"   },
                  { label: "Right — summary beside reviews",   value: "right"  },
                  { label: "Top   — summary above reviews",    value: "top"    },
                  { label: "Bottom — summary below reviews",   value: "bottom" },
                ]}
              />
              <ColorField label="Star Color"   value={starColor} onChange={setStarColor} />
              <RangeField label="Gap Between Stars" value={starGap} onChange={setStarGap} min={0} max={12} step={1} unit="px" />
              <RangeField label="Review Text Size" value={reviewSize} onChange={setReviewSize} min={12} max={24} unit="px" />
              <RangeField label="Max Reviews Shown" value={maxRev} onChange={setMaxRev} min={2} max={20} />
              <ToggleField label="Show 'Write a Review' button" checked={showWriteReviewBtn} onChange={setShowWriteReviewBtn}
                helpText="Adds a button that scrolls to the write-review form on the same page" />
              {showWriteReviewBtn && (
                <ColorField label="'Write a Review' Button Color" value={writeBtnColor} onChange={setWriteBtnColor} />
              )}
              <ToggleField label="Show verified badge"  checked={verified} onChange={setVerified} />
              <ToggleField label="Show reviewer avatar" checked={avatar}   onChange={setAvatar} />
              <ToggleField label="Show review date"     checked={date}     onChange={setDate} />
              <ToggleField label="Show 'Was this review helpful?' voting" checked={showHelpfulVoting} onChange={setShowHelpfulVoting}
                helpText="Lets shoppers mark each review 👍 helpful or 👎 not helpful" />
              <RangeField label="Section Top Padding"    value={paddingTop}    onChange={setPaddingTop}    min={0} max={120} step={4} unit="px" />
              <RangeField label="Section Bottom Padding" value={paddingBottom} onChange={setPaddingBottom} min={0} max={120} step={4} unit="px" />
            </>
          ),
        }] : []),
        ...(isClassicList ? [{
          key: "classiclist", label: "Classic List Options",
          content: (
            <>
              <SelectField
                label="Text Alignment"
                value={textAlign}
                onChange={setTextAlign}
                options={[
                  { label: "Left",   value: "left"   },
                  { label: "Center", value: "center" },
                  { label: "Right",  value: "right"  },
                ]}
              />
              <RangeField label="Review Font Size"  value={reviewSize}    onChange={setReviewSize}    min={12} max={24} unit="px" />
              <RangeField label="Name / Meta Size"  value={metaSize}      onChange={setMetaSize}      min={10} max={20} unit="px" />
              <RangeField label="Reviews per Page"  value={maxRev}        onChange={setMaxRev}        min={2}  max={20} />
              <RangeField label="Row Spacing"       value={cardGap}       onChange={setCardGap}       min={0}  max={48} step={4} unit="px" />
              <RangeField label="Section Top Padding"    value={paddingTop}    onChange={setPaddingTop}    min={0} max={120} step={4} unit="px" />
              <RangeField label="Section Bottom Padding" value={paddingBottom} onChange={setPaddingBottom} min={0} max={120} step={4} unit="px" />
              <ToggleField label="Show verified badge"  checked={verified} onChange={setVerified} />
              <ToggleField label="Show reviewer avatar" checked={avatar}   onChange={setAvatar} />
              <ToggleField label="Show review date"     checked={date}     onChange={setDate} />
            </>
          ),
        }] : []),
        ...(!ownSection ? [{
          key: "advanced", label: "Advanced",
          content: (
            <>
              <RangeField label="Section Padding Top" value={paddingTop} onChange={setPaddingTop} min={0} max={120} step={4} unit="px" />
              <RangeField label="Section Padding Bottom" value={paddingBottom} onChange={setPaddingBottom} min={0} max={120} step={4} unit="px" />
              {has("cardPadding") && <RangeField label="Card Padding" value={cardPadding} onChange={setCardPadding} min={8} max={48} step={4} unit="px" />}
              {has("cardGap") && <RangeField label="Card Gap" value={cardGap} onChange={setCardGap} min={4} max={48} step={4} unit="px" />}
              {has("radius") && <RangeField label="Card Border Radius" value={borderRadius} onChange={setBorderRadius} min={0} max={32} step={2} unit="px" />}
              {has("shadow") && <ToggleField label="Show card shadow" checked={shadow} onChange={setShadow} />}
              {has("slidesPerView") && (
                <RangeField
                  label="Reviews shown at once"
                  value={slidesPerView} onChange={setSlidesPerView} min={1} max={3} step={1}
                />
              )}
              {has("autoplay") && !isInstaStories && <ToggleField label="Autoplay slides" checked={autoplay} onChange={setAutoplay} />}
              {has("arrows") && <ToggleField label="Show prev/next arrows" checked={showArrows} onChange={setShowArrows} />}
              {has("dots") && <ToggleField label="Show dot indicators" checked={showDots} onChange={setShowDots} />}
              {isInstaStories && (
                <ToggleField
                  label={style === "insta_reels" ? "Autoplay videos on scroll" : style === "insta_phone" ? "Auto-advance reviews" : "Auto-advance stories"}
                  checked={autoplay} onChange={setAutoplay}
                  helpText={style === "insta_reels"
                    ? "Off: tap a video to play/pause it manually"
                    : style === "insta_phone"
                    ? "Off: the phone only changes when a review in the list is clicked"
                    : "Off: viewer waits for a tap on the left/right side to move between stories"}
                />
              )}
              {has("minRating") && (
                <PolarisSelect
                  label="Lowest rating to show"
                  value={String(minRating)}
                  onChange={(v) => setMinRating(Number(v))}
                  options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: n === 1 ? "All ratings" : `${n} stars and up` }))}
                  details="The average and review count always include every review."
                />
              )}
              {has("perPage") && (
                <PolarisSelect
                  label="Reviews before Show more"
                  value={String(perPage)}
                  onChange={(v) => setPerPage(Number(v))}
                  options={[3, 5, 8, 10, 15, 20].map((n) => ({ value: String(n), label: String(n) }))}
                />
              )}
              {has("side") && (
                <PolarisSelect
                  label={style === "trl_popup" ? "Pop-up position" : "Tab position"}
                  value={floatingSide}
                  onChange={setFloatingSide}
                  options={[{ value: "left", label: style === "trl_popup" ? "Bottom left" : "Left edge" }, { value: "right", label: style === "trl_popup" ? "Bottom right" : "Right edge" }]}
                />
              )}
              {isPopup && (
                <ToggleField label="Enable popup widget" checked={popupEnabled} onChange={setPopupEnabled} helpText="A floating button + modal that shows reviews on click" />
              )}
            </>
          ),
        }] : []),
      ]}
      preview={(device) => (
        // <div style={{ display: 'flex', flexDirection: 'column', gap: 36 }} className="tr-app-routes-app-widgets-key-div-32">
        //   <div className="tr-app-routes-app-widgets-key-div-33">
        //     <div style={{ fontSize: 11, fontWeight: 600, color: '#6b6b6b', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12 }} className="tr-app-routes-app-widgets-key-div-34">Widget Preview</div>
        //     <ReviewWidgetPreview style={style} settings={previewSettings} heading={heading || "What our customers say"} />
        //   </div>
        //   <ModalPreview accentColor={accentColor} starColor={starColor} />
        // </div>
        <div
  style={{
    display: "flex",
    flexDirection: "column",
    gap: 24,
    width: "100%",
    fontSize: 14,
    boxSizing: "border-box",
  }}
  className="tr-app-routes-app-widgets-key-div-32 tr-widget-preview-wrapper"
>
  <style>{`
    .tr-widget-preview-wrapper,
    .tr-widget-preview-wrapper *{
      box-sizing:border-box;
    }

    .tr-widget-preview-card{
      transition:
        border-color .18s ease,
        box-shadow .18s ease,
        transform .18s ease;
    }

    .tr-widget-preview-card:hover{
      border-color:#C2D9E8 !important;
      box-shadow:0 14px 34px rgba(16,34,74,.085) !important;
    }

    @media(max-width:768px){
      .tr-widget-preview-wrapper{
        gap:18px !important;
      }

      .tr-widget-preview-card{
        border-radius:16px !important;
      }

      .tr-widget-preview-header{
        padding:14px !important;
      }

      .tr-widget-preview-content{
        padding:14px !important;
      }

      .tr-widget-preview-title{
        font-size:14px !important;
      }

      .tr-widget-preview-description{
        font-size:12px !important;
      }
    }

    @media(max-width:480px){
      .tr-widget-preview-wrapper{
        gap:14px !important;
      }

      .tr-widget-preview-header{
        padding:12px !important;
        gap:9px !important;
      }

      .tr-widget-preview-content{
        padding:10px !important;
      }

      .tr-widget-preview-icon{
        width:34px !important;
        height:34px !important;
      }

      .tr-widget-preview-badge{
        display:none !important;
      }
    }
  `}</style>

  {/* Widget Preview */}
  <div
    style={{
      width: "100%",
      background: "#FFFFFF",
      border: "1px solid #E3E3E3",
      borderRadius: 18,
      overflow: "hidden",
      boxShadow: "0 10px 28px rgba(16,34,74,.06)",
    }}
    className="tr-app-routes-app-widgets-key-div-33 tr-widget-preview-card"
  >
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        padding: "15px 17px",
        borderBottom: "1px solid #E2ECF3",
        background:
          "linear-gradient(135deg,#FFFFFF 0%,#F5F9FF 100%)",
      }}
      className="tr-widget-preview-header"
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          minWidth: 0,
        }}
      >
        <span
          style={{
            width: 38,
            height: 38,
            borderRadius: 11,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            background:
              "linear-gradient(145deg,#EDF5FF,#E1EEF6)",
            border: "1px solid #E3E3E3",
            color: "#10224A",
            boxShadow: "0 1px 0 rgba(26,26,26,.07), 0 0 0 1px rgba(26,26,26,.02)",
          }}
          className="tr-widget-preview-icon"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
          >
            <rect
              x="4"
              y="5"
              width="16"
              height="14"
              rx="2"
              stroke="currentColor"
              strokeWidth="1.7"
            />
            <path
              d="M7 9H17M7 13H14"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
            <path
              d="M7 16H11"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          </svg>
        </span>

        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontSize: 14.5,
              fontWeight: 800,
              color: "#10224A",
              lineHeight: 1.3,
              letterSpacing: "-.015em",
            }}
            className="tr-app-routes-app-widgets-key-div-34 tr-widget-preview-title"
          >
            Widget Preview
          </div>

          <div
            style={{
              fontSize: 12,
              color: "#879FAF",
              marginTop: 3,
              lineHeight: 1.4,
            }}
            className="tr-widget-preview-description"
          >
            See how your review widget looks on the storefront
          </div>
        </div>
      </div>

      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 5,
          padding: "5px 9px",
          borderRadius: 999,
          background: "#F1F7FA",
          border: "1px solid #E3E3E3",
          color: "#5C5F62",
          fontSize: 10.5,
          fontWeight: 750,
          flexShrink: 0,
          whiteSpace: "nowrap",
        }}
        className="tr-widget-preview-badge"
      >
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: "50%",
            background: "#303030",
          }}
        />

        Live Preview
      </span>
    </div>

    <div
      style={{
        padding: "18px",
        background:
          "radial-gradient(circle at 50% 0%, rgba(213,230,251,.38), transparent 35%), #F6FAFC",
      }}
      className="tr-widget-preview-content"
    >
      <div
        style={{
          width: "100%",
          overflow: "hidden",
          borderRadius: 14,
          background: "#FFFFFF",
          border: "1px solid #E0EAF1",
          boxShadow: "0 8px 22px rgba(16,34,74,.055)",
        }}
      >
        <ReviewWidgetPreview
          style={style}
          settings={device === "mobile" ? { ...previewSettings, columns: 1, slidesPerView: 1 } : previewSettings}
          heading={heading || (key === "happy_page" ? "Happy customers" : "What our customers say")}
        />
      </div>
    </div>
  </div>

  {/* Modal Preview */}
  {/* <div
    style={{
      width: "100%",
      background: "#FFFFFF",
      border: "1px solid #E3E3E3",
      borderRadius: 18,
      overflow: "hidden",
      boxShadow: "0 10px 28px rgba(16,34,74,.06)",
    }}
    className="tr-widget-preview-card"
  >
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        padding: "15px 17px",
        borderBottom: "1px solid #E2ECF3",
        background:
          "linear-gradient(135deg,#FFFFFF 0%,#F5F9FF 100%)",
      }}
      className="tr-widget-preview-header"
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          minWidth: 0,
        }}
      >
        <span
          style={{
            width: 38,
            height: 38,
            borderRadius: 11,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            background:
              "linear-gradient(145deg,#EDF5FF,#E1EEF6)",
            border: "1px solid #E3E3E3",
            color: "#10224A",
            boxShadow: "0 1px 0 rgba(26,26,26,.07), 0 0 0 1px rgba(26,26,26,.02)",
          }}
          className="tr-widget-preview-icon"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
          >
            <rect
              x="5"
              y="5"
              width="14"
              height="14"
              rx="2.5"
              stroke="currentColor"
              strokeWidth="1.7"
            />
            <path
              d="M8 9H16M8 12H14M8 15H12"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          </svg>
        </span>

        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontSize: 14.5,
              fontWeight: 800,
              color: "#10224A",
              lineHeight: 1.3,
              letterSpacing: "-.015em",
            }}
            className="tr-widget-preview-title"
          >
            Review Modal Preview
          </div>

          <div
            style={{
              fontSize: 12,
              color: "#879FAF",
              marginTop: 3,
              lineHeight: 1.4,
            }}
            className="tr-widget-preview-description"
          >
            Preview the review submission experience
          </div>
        </div>
      </div>

      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 5,
          padding: "5px 9px",
          borderRadius: 999,
          background: "#F1F7FA",
          border: "1px solid #E3E3E3",
          color: "#5C5F62",
          fontSize: 10.5,
          fontWeight: 750,
          flexShrink: 0,
          whiteSpace: "nowrap",
        }}
        className="tr-widget-preview-badge"
      >
        Preview
      </span>
    </div>

    <div
      style={{
        padding: "18px",
        background:
          "radial-gradient(circle at 50% 0%, rgba(213,230,251,.38), transparent 35%), #F6FAFC",
      }}
      className="tr-widget-preview-content"
    >
      <ModalPreview
        accentColor={accentColor}
        starColor={starColor}
      />
    </div>
  </div> */}
</div>
      )}
    />
  );
}

// Discard (from the save bar) remounts the page so every field goes back to the saved values.
export default function WidgetCustomizePage() {
  const [version, setVersion] = useState(0);
  const { key, isPro } = useLoaderData();
  if (PRO_WIDGET_KEYS.has(key) && !isPro) {
    const meta = defaultsFor(key);
    return (
      <div style={{ minHeight: "100vh", background: "#F1F1F1", fontFamily: "var(--app-font-family)", padding: "8px 16px 32px" }}>
        <AdvancedPaywall
          title={`${meta.label} — Advanced Plan`}
          description="This widget is part of the Advanced plan. Upgrade to add it to your store."
          features={[
            "Instagram-style Stories (6 designs)",
            "Photo + Review Slider",
            "Google Reviews widget",
            "Everything else in Advanced",
          ]}
          accentColor="#10224A"
        />
      </div>
    );
  }
  return <WidgetCustomizePageInner key={version} onDiscard={() => setVersion((v) => v + 1)} />;
}
