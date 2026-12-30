// app/routes/api.review.jsx
import prisma from "../db.server";
import { queueRatingSync } from "../utils/productRatings.server";
import { authenticate } from "../shopify.server";
import { saveUpload, UploadError, cleanStorefrontMediaUrl } from "../utils/uploads.server";
import { REVIEW_TRANSLATIONS, QA_TRANSLATIONS, SLIDER_TRANSLATIONS, resolveLanguage, isStockHeading } from "../utils/widgetTranslations.server";
import { translateReviews, translateQuestions } from "../utils/reviewTranslation.server";
import { notifyIntegrations } from "../utils/events.server";
import { LAYOUTS, PRO_LAYOUT_VALUES, DEFAULT_FREE_LAYOUT } from "../utils/homepageReviewLayouts";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import { PRO_WIDGET_STYLES } from "../utils/proWidgets";
import { batchRatings } from "../utils/ratings.server";
import { getStorefrontContent } from "../utils/social-video.server";
import { withDemoData } from "../utils/demoReviews.server";
import { getProductCards, productExists } from "../utils/productCards.server";
import { allowRequest, clientKey, TOO_MANY_MESSAGE } from "../utils/rateLimit.server";
import { recordWidgetEvents, recordWidgetSpeed } from "../utils/widgetStats.server";
import { storefrontAbTest } from "../utils/abTests.server";
import { unsavedWidgetSettings } from "../utils/widgetKeyDefaults";
import { isVerifiedPurchase } from "../utils/verifiedReview.server";
import { HAPPY_PAGE_DEFAULTS, isUntouchedWidgetRow } from "../utils/happyPageDefaults";

const normalizeProductId = (value) => {
  const normalized = String(value ?? "")
    .trim()
    .replace(/^gid:\/\/shopify\/Product\//, "");
  return normalized || null;
};

const normalizeRating = (value) => {
  const rating = Number(value);
  if (!Number.isFinite(rating)) return 5;
  return Math.min(5, Math.max(1, Math.round(rating)));
};

// Storefront text is kept as plain text: tags are removed, and lengths are
// capped to the database columns (VARCHAR 191) so a long value can't cause a
// 500. Widgets also escape on display; this is the second layer.
const stripTags = (value) => String(value ?? "").replace(/<\/?[a-zA-Z!?][^>]*>?/g, "");
const clip = (value, max) => Array.from(value).slice(0, max).join("");

const normalizeCustomer = (value) => {
  const customer = clip(stripTags(value).trim(), 80).trim();
  return customer || "Anonymous";
};

const normalizeComment  = (value) => clip(stripTags(value).trim(), 5000);
const normalizeTitle    = (value) => clip(stripTags(value).trim(), 150).trim() || null;
const normalizeEmail    = (value) => {
  const email = String(value ?? "").trim().toLowerCase();
  return email && email.length <= 191 ? email : null;
};

// ── Auth helper ────────────────────────────────────────────────────────────────
async function getScopedShop(request) {
  const context = await authenticate.public.appProxy(request);
  const url     = new URL(request.url);
  const shop    = context.session?.shop || url.searchParams.get("shop");

  if (!shop) throw new Response("Shop context not found", { status: 401 });

  return { context, shop, url };
}

// ── "Auto" Saved widget resolution ─────────────────────────────────────────────
// Shopify's addAppBlockId deep link can't prefill block settings, so every
// widget in the admin gallery installs the same "Trust Reviews" block. A block
// left on "Auto" asks here which widget it is:
//   • already assigned            → that widget, forever
//   • new block in the Theme Editor, and a widget's "Install to Theme" was
//     clicked in the last 30 min and not yet claimed → that widget
//   • anything else               → review_widget (pinned, so an existing
//     block can never grab a later install)
// Storefront (non-editor) renders of an unassigned block pin to the default
// too, so blocks already live on the store are locked before any install.
// Only widgets whose install still adds the shared "Reviews Showcase" block can
// be claimed. The other showcase layouts have their own block (showcase-*.liquid)
// with a fixed key, so an install click for them must not be grabbed by a
// Reviews Showcase block added later. Blocks already assigned keep their widget.
const AUTO_WIDGET_KEYS = new Set(["review_widget", "popup_reviews", "floating_reviews_tab", "happy_page", "quote_cards_slider"]);
const AUTO_CLAIM_WINDOW_MS = 30 * 60 * 1000;

async function resolveAutoWidgetKey(shop, blockId, designMode) {
  if (!blockId) return "review_widget";
  try {
    const existing = await prisma.widgetBlockAssignment.findUnique({
      where: { shop_blockId: { shop, blockId } },
      select: { widgetKey: true },
    });
    if (existing) return existing.widgetKey;

    let widgetKey = "review_widget";
    if (designMode) {
      const install = await prisma.widgetInstall.findFirst({
        where: {
          shop,
          widgetKey: { in: [...AUTO_WIDGET_KEYS] },
          installedAt: { gte: new Date(Date.now() - AUTO_CLAIM_WINDOW_MS) },
        },
        orderBy: { installedAt: "desc" },
        select: { widgetKey: true, installedAt: true },
      });
      // Unclaimed = no block has taken *this* widget since the click. Default
      // pins of other blocks (e.g. a visitor's first render) don't consume it.
      const claimed = install && await prisma.widgetBlockAssignment.findFirst({
        where: { shop, widgetKey: install.widgetKey, createdAt: { gte: install.installedAt } },
        select: { id: true },
      });
      if (install && !claimed) widgetKey = install.widgetKey;
    }

    // upsert with an empty update: if two renders race, the first write wins
    // and both end up reading the same assignment.
    const saved = await prisma.widgetBlockAssignment.upsert({
      where: { shop_blockId: { shop, blockId } },
      update: {},
      create: { shop, blockId, widgetKey },
      select: { widgetKey: true },
    });
    return saved.widgetKey;
  } catch (e) {
    // Table not migrated yet (run `npx prisma db push`) — behave like before.
    console.error("[auto widget] resolve failed:", e.message);
    return "review_widget";
  }
}

// ── Product-page blocks: move to their spot on new installs ─────────────────
// "Install" on the app's Widgets page adds these blocks to the product info
// section, but Shopify puts them at the end of it, so each block moves itself
// (snippets/block-position.liquid) under the title or under the buy buttons.
// Only a block added from that Install click moves (same claim window as the
// Auto widget above); every block that already existed is pinned to "here" on
// its first render, so live stores never change layout.
const POSITIONED_WIDGETS = new Set([
  "inline_rating", "star_rating_badge", "verified_counter", "trust_medals", "ai_reviews_summary",
]);

async function resolveBlockPlacement(shop, widget, blockId, designMode) {
  if (!blockId || !POSITIONED_WIDGETS.has(widget)) return "here";
  const MOVE = `${widget}:move`;
  const HERE = `${widget}:here`;
  try {
    const existing = await prisma.widgetBlockAssignment.findUnique({
      where: { shop_blockId: { shop, blockId } },
      select: { widgetKey: true },
    });
    if (existing) return existing.widgetKey === MOVE ? "move" : "here";

    let widgetKey = HERE;
    if (designMode) {
      const install = await prisma.widgetInstall.findFirst({
        where: { shop, widgetKey: widget, installedAt: { gte: new Date(Date.now() - AUTO_CLAIM_WINDOW_MS) } },
        select: { installedAt: true },
      });
      const claimed = install && await prisma.widgetBlockAssignment.findFirst({
        where: { shop, widgetKey: MOVE, createdAt: { gte: install.installedAt } },
        select: { id: true },
      });
      if (install && !claimed) widgetKey = MOVE;
    }

    const saved = await prisma.widgetBlockAssignment.upsert({
      where: { shop_blockId: { shop, blockId } },
      update: {},
      create: { shop, blockId, widgetKey },
      select: { widgetKey: true },
    });
    return saved.widgetKey === MOVE ? "move" : "here";
  } catch (e) {
    console.error("[block placement] resolve failed:", e.message);
    return "here";
  }
}

// ── Store / product upsert ─────────────────────────────────────────────────────
async function ensureStoreAndProduct(shop, rawProductId) {
  const shopifyProductId = normalizeProductId(rawProductId);
  if (!shopifyProductId) return null;

  const store = await prisma.store.upsert({
    where:  { shop },
    update: {},
    create: { shop },
    select: { id: true, autoPublish: true },
  });

  // A product id the app hasn't seen before must be a real product of this
  // shop, so random ids sent to the proxy don't pile up junk Product rows.
  const where = { storeId_shopifyProductId: { storeId: store.id, shopifyProductId } };
  const known = await prisma.product.findUnique({ where, select: { id: true } });
  if (!known && !(await productExists(shop, shopifyProductId))) return null;

  const product = await prisma.product.upsert({
    where,
    update: {},
    create: { storeId: store.id, shopifyProductId },
    select: { id: true, groupId: true },
  });

  return { storeId: store.id, productId: product.id, groupId: product.groupId, autoPublish: store.autoPublish };
}

// ── File upload ────────────────────────────────────────────────────────────────
// Safe name, photo/video only, size limit: see uploads.server.js.
async function handleFileUpload(file) {
  if (!file || typeof file === "string") return null;
  return saveUpload(file);
}

// ── Loader ────────────────────────────────────────────────────────────────────
// Theme Editor requests (designMode=1) get sample data when the real answer is
// empty, so a freshly added block is never blank. See demoReviews.server.js.
export async function loader(args) {
  const response = await reviewsLoader(args);
  return withDemoData(response, new URL(args.request.url));
}

async function reviewsLoader({ request }) {
  const { shop, url } = await getScopedShop(request);

  // ── Star ratings for many products at once (Collection Star Ratings embed) ──
  if (url.searchParams.get("type") === "ratings-batch") {
    return Response.json(await batchRatings(shop, url.searchParams.get("product_ids") || ""));
  }

  // ── Storefront badge script (loaded by the Trust Reviews Engine app embed) ──
  // Shopify no longer lets this app create script tags, so the embed loads it
  // through the app proxy instead. Same script as /api/widget.
  if (url.searchParams.get("type") === "widget-script") {
    const { loader: widgetLoader } = await import("./api.widget");
    return widgetLoader({ request });
  }

  // ── Master widget switch (storefront blocks hide themselves when false) ──
  if (url.searchParams.get("type") === "widget-status") {
    // Fail open: if the column isn't deployed yet, widgets stay on.
    const row = await prisma.store.findUnique({ where: { shop }, select: { widgetsEnabled: true } }).catch(() => null);
    return Response.json({ enabled: row ? row.widgetsEnabled !== false : true }, {
      headers: { "Cache-Control": "public, max-age=60", "Access-Control-Allow-Origin": "*" },
    });
  }

  // ── Product-page block placement ("move" | "here") ───────────────────────
  if (url.searchParams.get("type") === "block-placement") {
    const placement = await resolveBlockPlacement(
      shop,
      url.searchParams.get("widget") || "",
      url.searchParams.get("blockId"),
      url.searchParams.get("designMode") === "true",
    );
    return Response.json({ placement });
  }

  // ── Custom CSS / JS injection ─────────────────────────────────────────────
  if (url.searchParams.get("type") === "custom-code") {
    const cc = await prisma.storeCustomCode.findUnique({ where: { shop } });
    const field = url.searchParams.get("field") || "css";
    const content = (field === "js" ? cc?.customJs : cc?.customCss) || "";
    return new Response(content, {
      headers: {
        "Content-Type": field === "js" ? "text/javascript" : "text/css",
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "public, max-age=300",
      },
    });
  }

  // ── Review form settings ───────────────────────────────────────────────────
  if (url.searchParams.get("type") === "form-settings") {
    const [formSettings, langStore] = await Promise.all([
      prisma.reviewFormSettings.findUnique({ where: { shop } }),
      prisma.store.findUnique({ where: { shop }, select: { language: true } }),
    ]);

    return Response.json({
      settings: formSettings || {
        accentColor: "#1a1a1a", fontFamily: "inherit", backgroundColor: "#FFFFFF",
        borderRadius: 3, buttonTextColor: "#FFFFFF", showWriteReview: true,
      },
      language: resolveLanguage(url.searchParams.get("locale"), langStore?.language),
    });
  }

  // ── Store-wide review totals (for the All Reviews Counter widget) ─────────
  if (url.searchParams.get("type") === "store-totals") {
    const totalsStore = await prisma.store.findUnique({ where: { shop }, select: { id: true, language: true } });
    const totalsLanguage = resolveLanguage(url.searchParams.get("locale"), totalsStore?.language);

    if (!totalsStore) {
      return Response.json({ total: 0, averageRating: 0, language: totalsLanguage });
    }

    const [total, summary] = await Promise.all([
      prisma.review.count({ where: { storeId: totalsStore.id, status: "approved" } }),
      prisma.review.aggregate({ where: { storeId: totalsStore.id, status: "approved" }, _avg: { rating: true } }),
    ]);

    return Response.json({
      total,
      averageRating: summary._avg.rating || 0,
      language: totalsLanguage,
    });
  }

  // ── Questions & Answers (answered, for storefront display) ────────────────
  if (url.searchParams.get("type") === "questions") {
    const qProductId = normalizeProductId(url.searchParams.get("productId"));
    const langStore = await prisma.store.findUnique({ where: { shop }, select: { id: true, language: true } });
    const qaLanguage = resolveLanguage(url.searchParams.get("locale"), langStore?.language);
    const qaTranslations = QA_TRANSLATIONS[qaLanguage] || QA_TRANSLATIONS.en;

    if (!qProductId || !langStore) {
      return Response.json({ questions: [], language: qaLanguage, translations: qaTranslations });
    }

    const product = await prisma.product.findUnique({
      where: { storeId_shopifyProductId: { storeId: langStore.id, shopifyProductId: qProductId } },
      select: { id: true },
    });

    if (!product) {
      return Response.json({ questions: [], language: qaLanguage, translations: qaTranslations });
    }

    const questions = await prisma.question.findMany({
      where: { storeId: langStore.id, productId: product.id, status: "answered" },
      select: { id: true, customer: true, question: true, answer: true, createdAt: true, answeredAt: true },
      orderBy: { answeredAt: "desc" },
    });

    const translatedQuestions = await translateQuestions(shop, questions, qaLanguage, langStore.language || "en");

    return Response.json({ questions: translatedQuestions, language: qaLanguage, translations: qaTranslations });
  }

  // ── AI Reviews Summary (cached, for storefront display) ───────────────────
  if (url.searchParams.get("type") === "ai-summary") {
    const sProductId = normalizeProductId(url.searchParams.get("productId"));
    const [aiStore, aiWidget] = await Promise.all([
      prisma.store.findUnique({ where: { shop }, select: { id: true, language: true } }),
      prisma.widget.findUnique({
        where: { shop_widgetKey: { shop, widgetKey: "ai_summary" } },
        select: { accentColor: true, textColor: true, fontFamily: true },
      }),
    ]);

    const style = aiWidget || { accentColor: "#6B1A2C", textColor: "#333333", fontFamily: "inherit" };
    const aiLanguage = resolveLanguage(url.searchParams.get("locale"), aiStore?.language);

    if (!sProductId || !aiStore) {
      return Response.json({ summary: null, language: aiLanguage, style });
    }

    const sProduct = await prisma.product.findUnique({
      where: { storeId_shopifyProductId: { storeId: aiStore.id, shopifyProductId: sProductId } },
      select: { id: true },
    });

    if (!sProduct) {
      return Response.json({ summary: null, language: aiLanguage, style });
    }

    const aiSummary = await prisma.aiSummary.findUnique({
      where: { storeId_productId: { storeId: aiStore.id, productId: sProduct.id } },
      select: { summary: true, reviewCount: true },
    });

    return Response.json({
      summary: aiSummary?.summary || null,
      reviewCount: aiSummary?.reviewCount || 0,
      language: aiLanguage,
      style,
    });
  }

  // ── Happy Customers Page: every approved review, paged + sorted, with product cards ──
  if (url.searchParams.get("type") === "happy-page") {
    return happyPage(shop, url);
  }

  // ── Instagram / Facebook videos (Social Videos block) ─────────────────────
  const socialType = url.searchParams.get("type");
  if (socialType === "social-videos" || socialType === "social-feed" || socialType === "social-stories") {
    const limit = Math.min(30, Math.max(1, parseInt(url.searchParams.get("limit"), 10) || 12));
    try {
      const { items, account } = await getStorefrontContent(shop, {
        kind: socialType === "social-stories" ? "story" : "post",
        videosOnly: socialType === "social-videos",
        limit,
      });
      // "videos" kept for the Social Videos block already live in themes.
      return Response.json({ videos: items, items, account });
    } catch (err) {
      console.error("[api/review social]", err);
      return Response.json({ videos: [], items: [], account: null });
    }
  }

  // ── Google Reviews widget (Pro-gated; always served from cache) ───────────
  if (url.searchParams.get("type") === "google-reviews") {
    const isPro = await hasAdvancedAccess(shop);
    // reason: shown as a note in the Theme Editor only (shoppers see nothing).
    if (!isPro) return Response.json({ configured: false, reason: "plan" });

    const widget = await prisma.googleReviewsWidget.findUnique({ where: { shop } });
    if (!widget) return Response.json({ configured: false, reason: "setup" });

    const spacing = {
      fontFamily: widget.fontFamily,
      fontSize: widget.fontSize,
      headingFontSize: widget.headingFontSize,
      starSize: widget.starSize,
      padding: widget.padding,
      margin: widget.margin,
      gap: widget.gap,
      borderRadius: widget.borderRadius,
      borderColor: widget.borderColor,
      borderWidth: widget.borderWidth,
      maxWidth: widget.maxWidth,
      minHeight: widget.minHeight,
      showWriteReviewButton: widget.showWriteReviewButton,
      writeReviewButtonText: widget.writeReviewButtonText,
      reviewsPerPage: widget.reviewsPerPage,
    };
    const colors = {
      accentColor: widget.accentColor,
      starColor: widget.starColor,
      backgroundColor: widget.backgroundColor,
      textColor: widget.textColor,
    };

    // If the merchant connected their Business Profile via OAuth, serve the
    // full, paginated review set from our own DB instead of the 5-review
    // Places API cache.
    // Until the first sync has imported anything (or if Google API access is
    // not approved yet), keep serving the Place ID reviews below.
    const businessConnection = await prisma.googleBusinessConnection.findUnique({ where: { shop } });
    const fullReviewTotal = businessConnection?.connected
      ? await prisma.googleFullReview.count({ where: { shop } })
      : 0;
    if (fullReviewTotal > 0) {
      const perPage = Math.max(1, Math.min(50, parseInt(url.searchParams.get("perPage")) || widget.reviewsPerPage || 5));
      const page = Math.max(0, parseInt(url.searchParams.get("page")) || 0);

      const [totalCount, reviews] = await Promise.all([
        Promise.resolve(fullReviewTotal),
        prisma.googleFullReview.findMany({
          where: { shop },
          orderBy: { createTime: "desc" },
          skip: page * perPage,
          take: perPage,
        }),
      ]);

      // No Place ID rating cached: use the average of the imported reviews.
      let fullAverage = null;
      if (widget.cachedRating == null) {
        const agg = await prisma.googleFullReview.aggregate({ where: { shop, rating: { gt: 0 } }, _avg: { rating: true } });
        fullAverage = agg?._avg?.rating != null ? Math.round(agg._avg.rating * 10) / 10 : null;
      }

      return Response.json({
        configured: true,
        placeId: widget.placeId,
        style: widget.style,
        colors,
        spacing,
        rating: widget.cachedRating ?? fullAverage,
        reviewCount: totalCount,
        totalCount,
        page,
        perPage,
        reviews: reviews.map((r) => ({
          authorName: r.authorName,
          rating: r.rating,
          text: r.text,
          relativeTime: r.createTime ? new Date(r.createTime).toLocaleDateString() : "",
        })),
        displayName: widget.cachedDisplayName || businessConnection.locationName,
      });
    }

    if (!widget.placeId || !widget.cachedRating) return Response.json({ configured: false });

    return Response.json({
      configured: true,
      placeId: widget.placeId,
      style: widget.style,
      colors,
      spacing,
      rating: widget.cachedRating,
      reviewCount: widget.cachedReviewCount,
      reviews: widget.cachedReviews,
      displayName: widget.cachedDisplayName,
    });
  }

  // ── Widget defaults ────────────────────────────────────────────────────────
  if (url.searchParams.get("type") === "widget-defaults") {
    let widgetKey = url.searchParams.get("widgetKey") || "review_widget";
    if (widgetKey === "auto") {
      widgetKey = await resolveAutoWidgetKey(
        shop,
        url.searchParams.get("blockId"),
        url.searchParams.get("designMode") === "true",
      );
    }
    const langStore = await prisma.store.findUnique({ where: { shop }, select: { language: true } });
    const widgetLanguage = resolveLanguage(url.searchParams.get("locale"), langStore?.language);

    // Custom Template: read one specific WidgetTemplate by id (pinned via the
    // block's "Design to show" field in Theme Editor), falling back to the
    // active (isDefault=true) one when no id was pinned. `shop` is always
    // included in the where-clause so a block can never be pointed at another
    // store's template even if a templateId leaked or was guessed.
    if (widgetKey === "custom_template") {
      try {
        const templateId = url.searchParams.get("templateId");
        const tpl = templateId
          ? await prisma.widgetTemplate.findFirst({ where: { shop, id: templateId }, select: { blocks: true } })
          : await prisma.widgetTemplate.findFirst({ where: { shop, isDefault: true }, select: { blocks: true } });
        if (tpl?.blocks) {
          const LAYOUT_TO_STYLE = {
            grid:     "star_summary",
            list:     "list_view",
            masonry:  "masonry_wall",
            slider:   "slider",
            compact:  "compact_rows",
            featured: "summary_side",
          };

          // Page builder saves blocks as an array; legacy format is a plain object
          let s;
          if (Array.isArray(tpl.blocks)) {
            // Page builder stores { id, type, settings: {...} } per block
            const rlBlock  = tpl.blocks.find(b => b.type === "review_list") || {};
            const hdgBlock = tpl.blocks.find(b => b.type === "heading")     || {};
            const rls = rlBlock.settings  || {};
            const hdgs = hdgBlock.settings || {};
            const hasWriteBtn = tpl.blocks.some(b => b.type === "write_review");
            s = {
              layout:         rls.layout         || "grid",
              accentColor:    rls.accentColor    || "#6B1A2C",
              starColor:      rls.accentColor    || "#F59E0B",
              cardBg:         rls.cardBg         || "#FFFFFF",
              textColor:      rls.textColor      || "#333333",
              cardBorderColor: rls.cardBorder    || "#E5E5E5",
              showVerified:   rls.showVerified   ?? true,
              showAvatar:     rls.showAvatar     ?? true,
              showDate:       rls.showDate       ?? true,
              maxReviews:     rls.perPage        || 6,
              columnsDesktop: rls.columns        || 3,
              columnsTablet:  2,
              columnsMobile:  1,
              gap:            rls.gap            || 16,
              cardRadius:     rls.cardRadius     || 12,
              cardShadow:     rls.cardShadow     || "soft",
              headingText:    hdgs.text          || null,
              headingSize:    hdgs.fontSize      || 28,
              cardPadding:    rls.cardPadding    || 18,
              showWriteBtn:   hasWriteBtn,
              fontFamily:     rls.fontFamily     || "inherit",
            };
          } else {
            s = tpl.blocks;
          }

          return Response.json({
            settings: {
              defaultStyle:       LAYOUT_TO_STYLE[s.layout] || "star_summary",
              accentColor:        s.accentColor       || "#6B1A2C",
              starColor:          s.starColor         || "#F59E0B",
              cardBackground:     s.cardBg            || "#FFFFFF",
              textColor:          s.textColor         || "#333333",
              borderColor:        s.cardBorderColor   || "#E5E5E5",
              showVerified:       s.showVerified       ?? true,
              showAvatar:         s.showAvatar         ?? true,
              showDate:           s.showDate           ?? true,
              maxReviews:         s.maxReviews         || 6,
              columns:            s.columnsDesktop     || 3,
              tabletColumns:      s.columnsTablet      || 2,
              mobileColumns:      s.columnsMobile      || 1,
              cardGap:            s.gap                || 16,
              borderRadius:       s.cardRadius         || 12,
              showShadow:         (s.cardShadow || "soft") !== "none",
              heading:            s.headingText        || null,
              headingSize:        s.headingSize        || 28,
              cardPadding:        s.cardPadding        || 18,
              showWriteReviewBtn: s.showWriteBtn       ?? false,
              fontFamily:         s.fontFamily         || "inherit",
            },
            blocks: Array.isArray(tpl.blocks) ? tpl.blocks : null,
            ...(Array.isArray(tpl.blocks) ? await designCode(shop, templateId) : {}),
            language: widgetLanguage,
            translations: SLIDER_TRANSLATIONS[widgetLanguage] || SLIDER_TRANSLATIONS.en,
          });
        }
      } catch (e) {
        // widgetTemplate table not yet available — fall through to empty settings
      }
      return Response.json({
        settings: {},
        language: widgetLanguage,
        translations: SLIDER_TRANSLATIONS[widgetLanguage] || SLIDER_TRANSLATIONS.en,
      });
    }

    // ✅ FIX: was missing `return` — response was falling through to reviews logic
    const settings = await prisma.widget.findUnique({
      where: { shop_widgetKey: { shop, widgetKey } },
      select: {
        defaultStyle:    true,
        accentColor:     true,
        starColor:          true,
        starGap:            true,
        textAlign:          true,
        summaryPosition:    true,
        showWriteReviewBtn: true,
        heading:         true,
        showHeading:     true,
        contentFilter:   true,
        minRating:       true,
        perPage:         true,
        floatingSide:    true,

        fontFamily:      true,
        headingSize:     true,
        reviewSize:      true,
        metaSize:        true,

        backgroundColor: true,
        cardBackground:  true,
        textColor:       true,
        borderColor:     true,
        mutedTextColor:  true,
        headingColor:    true,
        writeBtnColor:   true,

        showVerified:    true,
        showAvatar:      true,
        showDate:        true,
        showHelpfulVoting: true,

        maxReviews:      true,

        columns:         true,
        tabletColumns:   true,
        mobileColumns:   true,

        paddingTop:      true,
        paddingBottom:   true,
        cardPadding:     true,
        cardGap:         true,

        borderRadius:    true,
        showShadow:      true,

        autoplay:        true,
        autoplaySpeed:   true,
        slidesPerView:   true,
        showArrows:      true,
        showDots:        true,

        popupEnabled:    true,
        popupDelay:      true,
        createdAt:       true,
        updatedAt:       true,
      },
    });

    // If the saved layout is Advanced-plan-only and the shop isn't currently
    // on that plan (e.g. it saved it, then downgraded), silently substitute
    // the free default instead of serving the locked layout.
    let finalSettings = settings || {};
    // Never saved in the app: use this widget's own design (slider, list,
    // pop-up…) instead of letting the storefront fall back to the dark grid.
    if (!settings) finalSettings = unsavedWidgetSettings(widgetKey) || {};
    // Happy Customers Page: shops that never saved its settings get its own layout.
    if (widgetKey === "happy_page" && (!settings || isUntouchedWidgetRow(settings))) {
      finalSettings = { ...finalSettings, ...HAPPY_PAGE_DEFAULTS };
    }
    const { createdAt: _c, updatedAt: _u, ...publicSettings } = finalSettings;
    finalSettings = publicSettings;
    // A default heading (incl. the old French DB default) is sent as "" so the
    // widget shows its translation in the store's language instead.
    if (isStockHeading(finalSettings.heading)) finalSettings = { ...finalSettings, heading: "" };
    // A Homepage Reviews block can pick its own layout in the Theme Editor, so
    // several blocks can show different designs. It replaces the app's saved
    // layout for that block only, and goes through the same plan check below.
    const blockLayout = url.searchParams.get("blockLayout");
    if (widgetKey === "homepage_reviews" && blockLayout && LAYOUTS.some((l) => l.key === blockLayout)) {
      finalSettings = { ...finalSettings, defaultStyle: blockLayout };
    }
    if (finalSettings.defaultStyle && PRO_LAYOUT_VALUES.has(finalSettings.defaultStyle)) {
      if (!(await hasAdvancedAccess(shop))) {
        finalSettings = { ...finalSettings, defaultStyle: DEFAULT_FREE_LAYOUT };
      }
    }

    // Pro designs (utils/proWidgets.js): a shop without Advanced access gets the
    // list, and the widget falls back to a free design or hides itself. The
    // block's design override is chosen in the browser, so the check runs there.
    const advanced = await hasAdvancedAccess(shop);
    const lockedStyles = advanced ? [] : [...PRO_WIDGET_STYLES];
    // Design A/B test (Advanced plan, utils/abTests.server.js): the widget
    // shows design B to half of the shoppers. Only while the saved design is
    // still the test's design A.
    const abTest = advanced ? await storefrontAbTest(shop, widgetKey, finalSettings.defaultStyle) : null;

    return Response.json({
      settings: finalSettings,
      widgetKey,
      lockedStyles,
      ...(abTest ? { abTest } : {}),
      language: widgetLanguage,
      translations: SLIDER_TRANSLATIONS[widgetLanguage] || SLIDER_TRANSLATIONS.en,
    });
  }

  // ── Reviews list ───────────────────────────────────────────────────────────
  const productId = normalizeProductId(url.searchParams.get("productId"));

  const [store, listSettingsRow] = await Promise.all([
    prisma.store.findUnique({ where: { shop }, select: { id: true, language: true } }),
    prisma.reviewListSettings.findUnique({ where: { shop } }),
  ]);

  const language = resolveLanguage(url.searchParams.get("locale"), store?.language);
  const sliderT = SLIDER_TRANSLATIONS[language] || SLIDER_TRANSLATIONS.en;
  const reviewTranslations = { ...sliderT, ...(REVIEW_TRANSLATIONS[language] || REVIEW_TRANSLATIONS.en) };
  const listSettings = listSettingsRow || {
    listStyle: "list", cardBackground: "#FFFFFF", cardBorderColor: "#000000",
    cardTextColor: "#333333", accentColor: "#1a1a1a", reviewsPerPage: 10,
    showAllProducts: false,
  };

  if (!store) {
    return Response.json({
      reviews: [], total: 0, averageRating: 0, page: 1, limit: 0, language,
      translations: reviewTranslations, listSettings,
    });
  }

  // No productId = store-wide request (homepage widget / review wall)
  if (!productId) {
    const storeLimit = Math.min(200, Math.max(1, parseInt(url.searchParams.get("limit") || "24")));

    // The Homepage Reviews widget specifically shows only reviews tagged
    // "Home" (set automatically on product-less CSV imports, or manually by
    // the merchant from any review's tag editor). Every other store-wide
    // consumer — the Review Wall widget, or this same endpoint called
    // without a widgetKey — keeps pooling all approved reviews as before.
    const widgetKey = url.searchParams.get("widgetKey");
    const storeWhere = { storeId: store.id, status: "approved" };
    if (widgetKey === "homepage_reviews") {
      storeWhere.tags = { contains: "Home" };
    }

    const [reviews, total, summary] = await Promise.all([
      prisma.review.findMany({
        where: storeWhere,
        select: {
          id: true, rating: true, comment: true, customer: true,
          title: true, likes: true, dislikes: true, createdAt: true,
          mediaUrl: true, mediaType: true, fileName: true,
          reply: true, repliedAt: true, isVerified: true,
        },
        orderBy: { createdAt: "desc" },
        take: storeLimit,
      }),
      prisma.review.count({ where: storeWhere }),
      prisma.review.aggregate({ where: storeWhere, _avg: { rating: true } }),
    ]);
    const translatedReviews = await translateReviews(shop, reviews, language, store.language || "en");
    return Response.json({
      reviews: translatedReviews, total,
      averageRating: summary._avg.rating || 0,
      page: 1, limit: reviews.length,
      language, translations: reviewTranslations, listSettings,
    });
  }

  const where = { storeId: store.id, status: "approved" };

  // showAllProducts pools reviews from every product in the store for this
  // widget only — other widgets (star rating, AI summary, etc.) keep filtering
  // by the current product as usual.
  if (!listSettings.showAllProducts) {
    const product = await prisma.product.findUnique({
      where: { storeId_shopifyProductId: { storeId: store.id, shopifyProductId: productId } },
      select: { id: true, groupId: true },
    });

    if (!product) {
      return Response.json({ reviews: [], total: 0, averageRating: 0, page: 1, limit: 0, language, translations: reviewTranslations, listSettings });
    }

    // Products grouped together (e.g. variants split into separate listings,
    // or duplicate listings) pool each other's reviews.
    if (product.groupId) {
      const groupProducts = await prisma.product.findMany({
        where: { groupId: product.groupId },
        select: { id: true },
      });
      where.productId = { in: groupProducts.map((p) => p.id) };
    } else {
      where.productId = product.id;
    }
  }

  const widgetKey = url.searchParams.get("widgetKey");
  if (widgetKey) {
    const widget = await prisma.widget.findUnique({
      where: { shop_widgetKey: { shop, widgetKey } },
      select: { contentFilter: true },
    });
    if (widget?.contentFilter === "video") where.mediaType = { startsWith: "video" };
    if (widget?.contentFilter === "photo") where.mediaType = { startsWith: "image" };
  }

  const [reviews, total, summary] = await Promise.all([
    prisma.review.findMany({
      where,
      select: {
        id: true, rating: true, comment: true, customer: true,
        title: true, likes: true, dislikes: true, createdAt: true,
        mediaUrl: true, mediaType: true, fileName: true,
        reply: true, repliedAt: true, sentiment: true, isVerified: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.review.count({ where }),
    prisma.review.aggregate({ where, _avg: { rating: true } }),
  ]);

  const translatedReviews = await translateReviews(shop, reviews, language, store.language || "en");

  return Response.json({
    reviews: translatedReviews,
    total,
    verifiedTotal: reviews.filter((r) => r.isVerified).length, // Verified Reviews Counter
    averageRating: summary._avg.rating || 0,
    page:  1,
    limit: reviews.length,
    language,
    translations: reviewTranslations,
    listSettings,
  });
}

// ── Happy Customers Page ─────────────────────────────────────────────────────
// sort: newest | oldest | highest | lowest | helpful | photos (only reviews with
// a photo or video). total / averageRating / distribution always cover every
// approved review; "matching" is the count for the current sort, for paging.
const HAPPY_SORTS = {
  newest:  [{ createdAt: "desc" }],
  oldest:  [{ createdAt: "asc" }],
  highest: [{ rating: "desc" }, { createdAt: "desc" }],
  lowest:  [{ rating: "asc" }, { createdAt: "desc" }],
  helpful: [{ likes: "desc" }, { createdAt: "desc" }],
  photos:  [{ createdAt: "desc" }],
};

// Default heading of the page when the merchant hasn't typed one.
const HAPPY_HEADING = {
  en: "Happy customers", hi: "खुश ग्राहक", es: "Clientes felices", fr: "Clients satisfaits", de: "Zufriedene Kunden",
  it: "Clienti soddisfatti", pt: "Clientes satisfeitos", nl: "Tevreden klanten", ar: "عملاء سعداء", zh: "满意的顾客",
  ja: "満足したお客様", ru: "Довольные покупатели", tr: "Mutlu müşteriler", pl: "Zadowoleni klienci", ko: "만족한 고객",
};
// "With photos" isn't in the shared translation tables yet.
const HAPPY_WITH_PHOTOS = {
  en: "With photos", hi: "फ़ोटो वाले", es: "Con fotos", fr: "Avec photos", de: "Mit Fotos", it: "Con foto",
  pt: "Com fotos", nl: "Met foto's", ar: "مع صور", zh: "带图片", ja: "写真付き", ru: "С фото",
  tr: "Fotoğraflı", pl: "Ze zdjęciami", ko: "사진 포함",
};

async function happyPage(shop, url) {
  const store = await prisma.store.findUnique({ where: { shop }, select: { id: true, language: true } });
  const language = resolveLanguage(url.searchParams.get("locale"), store?.language);
  const translations = {
    ...(SLIDER_TRANSLATIONS[language] || SLIDER_TRANSLATIONS.en),
    ...(REVIEW_TRANSLATIONS[language] || REVIEW_TRANSLATIONS.en),
    withPhotos: HAPPY_WITH_PHOTOS[language] || HAPPY_WITH_PHOTOS.en,
    happyHeading: HAPPY_HEADING[language] || HAPPY_HEADING.en,
  };
  const sort = HAPPY_SORTS[url.searchParams.get("sort")] ? url.searchParams.get("sort") : "newest";
  const perPage = Math.min(30, Math.max(1, parseInt(url.searchParams.get("limit"), 10) || 12));
  const page = Math.max(0, parseInt(url.searchParams.get("page"), 10) || 0);
  const empty = { reviews: [], total: 0, matching: 0, averageRating: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, page, perPage, hasMore: false, sort, language, translations };
  if (!store) return Response.json(empty);

  // "Reviews to include" from the widget's page in the app (all / photo / video).
  const widget = await prisma.widget.findUnique({ where: { shop_widgetKey: { shop, widgetKey: "happy_page" } }, select: { contentFilter: true } }).catch(() => null);
  const base = { storeId: store.id, status: "approved" };
  if (widget?.contentFilter === "photo") base.mediaType = { startsWith: "image" };
  if (widget?.contentFilter === "video") base.mediaType = { startsWith: "video" };
  const where = sort === "photos" ? { ...base, mediaUrl: { not: null } } : base;

  const [reviews, matching, summary, groups] = await Promise.all([
    prisma.review.findMany({
      where,
      select: {
        id: true, rating: true, comment: true, customer: true, title: true,
        likes: true, dislikes: true, createdAt: true, mediaUrl: true, mediaType: true,
        reply: true, repliedAt: true, isVerified: true,
        product: { select: { shopifyProductId: true } },
      },
      orderBy: HAPPY_SORTS[sort],
      skip: page * perPage,
      take: perPage,
    }),
    prisma.review.count({ where }),
    prisma.review.aggregate({ where: base, _avg: { rating: true }, _count: { _all: true } }),
    prisma.review.groupBy({ by: ["rating"], where: base, _count: { _all: true } }),
  ]);

  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const g of groups) if (distribution[g.rating] !== undefined) distribution[g.rating] = g._count._all;

  const cards = await getProductCards(shop, reviews.map((r) => r.product?.shopifyProductId));
  const translated = await translateReviews(shop, reviews, language, store.language || "en");
  const withProducts = translated.map(({ product, ...r }) => ({
    ...r,
    product: (product?.shopifyProductId && cards.get(String(product.shopifyProductId))) || null,
  }));

  return Response.json({
    ...empty,
    reviews: withProducts,
    total: summary._count._all,
    matching,
    averageRating: summary._avg.rating || 0,
    distribution,
    hasMore: (page + 1) * perPage < matching,
  });
}

// ── Action ────────────────────────────────────────────────────────────────────
// ── Helpful votes: one per shopper per review ──────────────────────────────────
// Same button again → vote removed; the other button → vote moves (e.g. likes -1,
// dislikes +1). Counts never drop below 0 (reviews may carry pre-existing
// anonymous counts from before votes were tracked).
async function castReviewVote(reviewId, voterId, wanted, retried = false) {
  try {
    return await prisma.$transaction(async (tx) => {
      const where = { reviewId_voterId: { reviewId, voterId } };
      const existing = await tx.reviewVote.findUnique({ where, select: { id: true, value: true } });
      const delta = { likes: 0, dislikes: 0 };
      const bump = (value, by) => { delta[value === 1 ? "likes" : "dislikes"] += by; };
      let myVote;

      if (!existing) {
        await tx.reviewVote.create({ data: { reviewId, voterId, value: wanted } });
        bump(wanted, 1); myVote = wanted;
      } else if (existing.value === wanted) {
        await tx.reviewVote.delete({ where: { id: existing.id } });
        bump(wanted, -1); myVote = 0;
      } else {
        const previous = existing.value;
        await tx.reviewVote.update({ where: { id: existing.id }, data: { value: wanted } });
        bump(previous, -1); bump(wanted, 1); myVote = wanted;
      }

      for (const field of ["likes", "dislikes"]) {
        if (delta[field] > 0) {
          await tx.review.update({ where: { id: reviewId }, data: { [field]: { increment: delta[field] } } });
        } else if (delta[field] < 0) {
          await tx.review.updateMany({ where: { id: reviewId, [field]: { gt: 0 } }, data: { [field]: { decrement: 1 } } });
        }
      }

      const review = await tx.review.findUnique({ where: { id: reviewId }, select: { id: true, likes: true, dislikes: true } });
      return { review, myVote };
    });
  } catch (e) {
    // Two clicks raced to create the same vote: the unique index rejected the
    // second one — replay it against the vote that now exists.
    if (e?.code === "P2002" && !retried) return castReviewVote(reviewId, voterId, wanted, true);
    throw e;
  }
}

export async function action({ request }) {
  const { shop, url } = await getScopedShop(request);
  const contentType = request.headers.get("content-type") || "";
  // Spam protection: per shopper limits (see utils/rateLimit.server.js).
  const limitKey = clientKey(request, shop);
  const tooMany = () => Response.json({ success: false, message: TOO_MANY_MESSAGE, error: TOO_MANY_MESSAGE }, { status: 429 });

  // File upload
  if (contentType.includes("multipart/form-data")) {
    if (!allowRequest("upload", limitKey)) return tooMany();
    try {
      const formData     = await request.formData();
      const file         = formData.get("file");
      const uploadedFile = await handleFileUpload(file);

      if (!uploadedFile) {
        return Response.json({ success: false, message: "No file uploaded or invalid file" }, { status: 400 });
      }
      return Response.json({ success: true, ...uploadedFile });
    } catch (error) {
      if (error instanceof UploadError) {
        return Response.json({ success: false, message: error.message }, { status: 400 });
      }
      console.error("[review upload] failed:", error.message);
      return Response.json({ success: false, message: "Upload failed" }, { status: 500 });
    }
  }

  let data;
  try {
    data = await request.json();
  } catch {
    return Response.json({ success: false, message: "Invalid request" }, { status: 400 });
  }
  if (!data || typeof data !== "object") {
    return Response.json({ success: false, message: "Invalid request" }, { status: 400 });
  }

  // Widget view/click counts from tr-track.js (counts only, nothing about
  // the shopper). Never fails the page: over the limit is just not counted.
  if (data.type === "track") {
    if (allowRequest("track", limitKey)) await recordWidgetEvents(shop, data.events);
    return Response.json({ success: true });
  }
  if (data.type === "speed") {
    if (allowRequest("track", limitKey)) await recordWidgetSpeed(shop, data);
    return Response.json({ success: true });
  }

  // Like / Dislike ("Was this review helpful?" voting)
  if (data.type === "like" || data.type === "dislike") {
    if (!allowRequest("vote", limitKey)) return tooMany();
    const store = await prisma.store.findUnique({ where: { shop }, select: { id: true } });
    if (!store) return Response.json({ success: false }, { status: 404 });

    const reviewId = Number(data.id);
    const owned = await prisma.review.findFirst({ where: { id: reviewId, storeId: store.id }, select: { id: true } });
    if (!owned) return Response.json({ success: false }, { status: 404 });

    // Logged-in shoppers: the app proxy's signed customer id (same vote on any
    // device). Guests: the random id the widget keeps in localStorage.
    const customerId = url.searchParams.get("logged_in_customer_id");
    const guestId = String(data.voterId || "");
    const voterId = customerId ? `c:${customerId}`
      : /^[A-Za-z0-9-]{8,64}$/.test(guestId) ? `g:${guestId}` : null;
    if (!voterId) return Response.json({ success: false, message: "Missing voter id" }, { status: 400 });

    const { review, myVote } = await castReviewVote(reviewId, voterId, data.type === "like" ? 1 : -1);
    return Response.json({ success: true, review, myVote });
  }

  // Ask a question
  if (data.type === "question") {
    if (!allowRequest("question", limitKey)) return tooMany();
    const scopedQProduct = await ensureStoreAndProduct(shop, data.productId);
    const question = clip(stripTags(data.question).trim(), 191).trim();

    if (!scopedQProduct || !question) {
      return Response.json({ success: false, message: "Invalid question payload" }, { status: 400 });
    }

    const created = await prisma.question.create({
      data: {
        storeId:   scopedQProduct.storeId,
        productId: scopedQProduct.productId,
        customer:  normalizeCustomer(data.customer),
        email:     normalizeEmail(data.email),
        question,
      },
      select: { id: true, status: true, createdAt: true },
    });

    return Response.json({ success: true, question: created }, { status: 201 });
  }

  // Create review
  if (!allowRequest("review", limitKey)) return tooMany();
  const scopedProduct = await ensureStoreAndProduct(shop, data.productId);
  const comment       = normalizeComment(data.comment);

  if (!scopedProduct || !comment) {
    return Response.json({ success: false, message: "Invalid review payload" }, { status: 400 });
  }

  // Auto-publish (set in Settings) skips the pending queue for new storefront
  // submissions. A status sent by the shopper is ignored, so nobody can
  // publish their own review past moderation.
  const status = scopedProduct.autoPublish ? "approved" : "pending";

  // Media: only a file our upload endpoint created; the type is taken from
  // the stored file's extension, not from the request.
  const mediaUrl  = cleanStorefrontMediaUrl(data.mediaUrl);
  const mediaExt  = mediaUrl ? mediaUrl.split(".").pop().toLowerCase() : "";
  const mediaType = !mediaUrl ? null
    : ["mp4", "mov", "webm"].includes(mediaExt) ? (mediaExt === "mov" ? "video/quicktime" : `video/${mediaExt}`)
    : `image/${mediaExt === "jpg" ? "jpeg" : mediaExt}`;

  const review = await prisma.review.create({
    data: {
      storeId:   scopedProduct.storeId,
      productId: scopedProduct.productId,
      email:     normalizeEmail(data.email),
      rating:    normalizeRating(data.rating),
      title:     normalizeTitle(data.title),
      comment,
      customer:  normalizeCustomer(data.customer),
      status,
      source:    "storefront",
      isVerified: await isVerifiedPurchase(shop, data.orderToken, normalizeProductId(data.productId)),
      mediaUrl,
      mediaType,
      fileName:  mediaUrl ? mediaUrl.split("/").pop() : null,
    },
    select: { id: true, status: true, createdAt: true, mediaUrl: true, mediaType: true },
  });
  // Published straight away: update the product's rating metafields.
  if (review.status === "approved" && scopedProduct.productId) queueRatingSync(shop, [scopedProduct.productId]);

  notifyIntegrations(shop, {
    metricName: "Review Submitted",
    email: normalizeEmail(data.email),
    properties: {
      rating: normalizeRating(data.rating),
      comment,
      customer: normalizeCustomer(data.customer),
      status: review.status,
    },
  }).catch((error) => console.error("notifyIntegrations failed:", error.message));

  // Review-reward coupon (Advanced plan only): shown immediately on the
  // thank-you state, regardless of moderation status, since the point is to
  // reward the act of reviewing. One code per email address per store: an
  // email that already left a storefront review gets no second code.
  const couponSettings = await prisma.reviewCoupon.findUnique({ where: { shop } });
  const reviewerEmail = normalizeEmail(data.email);
  let coupon = null;
  if (couponSettings?.enabled && couponSettings.code && reviewerEmail && (await hasAdvancedAccess(shop))) {
    const earlier = await prisma.review.count({
      where: {
        storeId: scopedProduct.storeId, email: reviewerEmail, source: "storefront", id: { not: review.id },
        // Photo/video-only coupon: an earlier text-only review doesn't use up the code.
        ...(couponSettings.mediaOnly ? { mediaUrl: { not: null } } : {}),
      },
    });
    // "Only reviews with a photo or video" (Review Coupon page) — off for existing stores.
    if (earlier === 0 && (!couponSettings.mediaOnly || review.mediaUrl)) coupon = { code: couponSettings.code, message: couponSettings.message };
  }

  return Response.json({ success: true, review, coupon }, { status: 201 });
}

// Page builder design CSS/JS (Code panel). Advanced plan only, like Custom
// CSS & JS. Read on its own so widgets keep working before `prisma db push`.
async function designCode(shop, templateId) {
  try {
    if (!(await hasAdvancedAccess(shop))) return {};
    const where = templateId ? { shop, id: templateId } : { shop, isDefault: true };
    const row = await prisma.widgetTemplate.findFirst({ where, select: { customCss: true, customJs: true } });
    return { customCss: row?.customCss || "", customJs: row?.customJs || "" };
  } catch {
    return {};
  }
}
