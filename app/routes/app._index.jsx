import { useLoaderData, useSubmit, useSearchParams, useFetcher, useActionData, useNavigate } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { useState, useRef, useEffect } from "react";
import { notifyIntegrations } from "../utils/events.server";
import InstallWidgetModal from "../components/InstallWidgetModal";
import RecommendedApps from "../components/RecommendedApps";
import ThemeStatusCard from "../components/ThemeStatusCard";
import QuickSetupCard from "../components/QuickSetupCard";
import DashboardOverview from "../components/DashboardOverview";
import SetupGuide from "../components/SetupGuide";
import { getOverviewMetrics, getSetupFacts, normalizeRange } from "../utils/dashboardMetrics.server";
import { buildReviewWhere, parseReviewFilters, FILTER_KEYS } from "../utils/reviewFilters";
import { logReviewEvent, logReviewEvents, idsForWhere } from "../utils/reviewLog.server";
import ReviewFiltersBar from "../components/ReviewFiltersBar";
import ImprovementReport from "../components/ImprovementReport";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import { isAiConfigured } from "../utils/ai.server";
import { getLatestReport } from "../utils/insights.server";
import { spamSignals } from "../utils/reviewSignals";
import { HIDE_REASONS } from "../utils/hideReasons";
import { BRAND } from "../utils/brand";
import { confirmDialog, notify } from "../utils/dialogs";
import { useActionFeedback } from "../utils/useActionFeedback";
import { PCheckbox, PSwitch, PSearchField, PTextField, PTextArea, PChip } from "../components/PolarisFields";
import { APP_SETTINGS, isSettingOn } from "../utils/appSettings.server";
import LocalDate from "../components/LocalDate";
import { queueRatingSync, productIdsOf, backfillOnce } from "../utils/productRatings.server";
//import { syncSubscriptionStatus, isDevStore } from "../billing.server";

const REVIEW_STATUSES = new Set(["pending", "approved", "rejected"]);


const SENTIMENT_META = {
  positive: { color: "#1f7a4d", label: "Positive" },
  neutral:  { color: "#8b8b96", label: "Neutral"  },
  negative: { color: "#a5423b", label: "Negative" },
};

const normalizeProductId = (value) => {
  const normalized = String(value ?? "")
    .trim()
    .replace(/^gid:\/\/shopify\/Product\//, "");
  return normalized || null;
};

const normalizeStatus = (value) => {
  const normalized = String(value ?? "").trim().toLowerCase();
  return REVIEW_STATUSES.has(normalized) ? normalized : "pending";
};

const normalizeRating = (value) => {
  const rating = Number(value);
  if (!Number.isFinite(rating)) return 5;
  return Math.min(5, Math.max(1, Math.round(rating)));
};

const normalizeCustomer = (value) => {
  const customer = String(value ?? "").trim();
  return customer || "Unknown";
};

const normalizeComment = (value) => String(value ?? "").trim();

const normalizeEmail = (value) => {
  const email = String(value ?? "").trim().toLowerCase();
  return email || null;
};

// Lets CSV imports preserve the review's original date instead of it always
// landing on today (the import time). Accepts ISO/most locale date strings
// as well as Unix timestamps (seconds or milliseconds), which some exports use.
const normalizeImportDate = (value) => {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  if (/^\d{10}$/.test(raw)) return new Date(Number(raw) * 1000);
  if (/^\d{13}$/.test(raw)) return new Date(Number(raw));
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

async function ensureStore(shop) {
  return db.store.upsert({
    where: { shop },
    update: {},
    create: { shop },
    select: { id: true },
  });
}

// Returns null when rawProductId is missing/unrecognized — callers decide
// whether that means "skip this row" or "import with no product assigned".
async function ensureProduct(storeId, rawProductId) {
  const shopifyProductId = normalizeProductId(rawProductId);
  if (!shopifyProductId) return null;

  const product = await db.product.upsert({
    where: { storeId_shopifyProductId: { storeId, shopifyProductId } },
    update: {},
    create: { storeId, shopifyProductId },
    select: { id: true },
  });

  return product.id;
}

/* ─────────────────────────────────────────
   LOCALE HELPER
───────────────────────────────────────── */
const SUPPORTED_LANGS = ["en", "hi", "es", "fr", "de", "it", "pt", "nl", "ar", "zh", "ja", "ru", "tr", "pl", "ko"];

function mapLocale(shopifyLocale = "en") {
  const base = shopifyLocale.split("-")[0].toLowerCase();
  return SUPPORTED_LANGS.includes(base) ? base : "en";
}

/* ─────────────────────────────────────────
   LOADER
───────────────────────────────────────── */
// Local Product ids whose Shopify title contains `term` (max 50 products).
async function productIdsMatching(admin, storeId, term) {
  try {
    const q = `title:*${String(term).replace(/["\\*:()]/g, " ").trim()}*`;
    const response = await admin.graphql(
      `query ($q: String!) { products(first: 50, query: $q) { nodes { id } } }`,
      { variables: { q } },
    );
    const json = await response.json();
    const shopifyIds = (json?.data?.products?.nodes || []).map((n) => String(n.id).split("/").pop());
    if (!shopifyIds.length) return [];
    const rows = await db.product.findMany({ where: { storeId, shopifyProductId: { in: shopifyIds } }, select: { id: true } });
    return rows.map((r) => r.id);
  } catch {
    return [];
  }
}

export const loader = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);
  // Product rating metafields (reviews.rating / reviews.rating_count) for
  // products that had reviews before they were kept in sync.
  backfillOnce(session.shop);

  const url = new URL(request.url);

  // Shopify passes the admin user's language as ?locale= when it opens the
  // embedded app. The language saved in Settings still wins below.
  let shopLocale = mapLocale(url.searchParams.get("locale") || "en");
  const page = Math.max(1, Number(url.searchParams.get("page") || 1));
  const tab = url.searchParams.get("tab") || "all";
  const search = url.searchParams.get("search") || "";
  const filters = parseReviewFilters(url.searchParams);
  const limit = 5;

  const store = await db.store.findUnique({
    where: { shop: session.shop },
    select: { id: true, language: true, autoPublish: true },
  });

  shopLocale = store?.language || shopLocale;

  // Promotional blocks are hidden unless AppSetting "promos.visible" is on.
  const showPromos = await isSettingOn(APP_SETTINGS.promos);
  // Own query + catch: keeps the dashboard working even before the new column exists.
  const guide = await db.store
    .findUnique({ where: { shop: session.shop }, select: { getStartedDismissed: true } })
    .catch(() => null);
  const getStartedDismissed = Boolean(guide?.getStartedDismissed);

  if (!store) {
    return {
      showPromos, getStartedDismissed,
      shopLocale,
      grouped: [], total: 0, page, limit,
      allCount: 0, approvedCount: 0, pendingCount: 0, rejectedCount: 0,
      ratingBreakdown: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 }, avgRating: 0, newThisWeek: 0,
      tab, search, filters, autoPublish: false,
      shop: session.shop, apiKey: process.env.SHOPIFY_API_KEY || "",
      metrics: await getOverviewMetrics(-1, { days: normalizeRange(url.searchParams.get("range")) }),
      setupFacts: await getSetupFacts(session.shop, null),
      isPro: await hasAdvancedAccess(session.shop), aiEnabled: await isAiConfigured(session.shop), insightReport: null,
    };
  }

  // Search also matches product names: look the term up in Shopify, then
  // match reviews of those products.
  const matchedProductIds = search ? await productIdsMatching(admin, store.id, search) : [];
  const where = buildReviewWhere(store.id, { tab, search, filters, productIds: matchedProductIds });

  const reviews = await db.review.findMany({
    where,
    include: { product: { select: { shopifyProductId: true } } },
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * limit,
    take: limit,
  });

  const productIds = [
    ...new Set(
      reviews
        .map((r) => r.product?.shopifyProductId)
        .filter((id) => id && /^\d+$/.test(id)),
    ),
  ];

  const products = Object.fromEntries(
    (
      await Promise.all(
        productIds.map(async (productId) => {
          try {
            const response = await admin.graphql(
              `{ product(id:"gid://shopify/Product/${productId}"){title featuredImage{url}} }`,
            );
            const data = await response.json();
            const product = data?.data?.product;
            return [
              productId,
              product ? { title: product.title, image: product.featuredImage?.url } : null,
            ];
          } catch {
            return [productId, null];
          }
        }),
      )
    ).filter(([, value]) => value),
  );

  // Reviews imported without a product ID (or whose product was deleted)
  // have no `product` row at all — group those under "Unassigned" so they're
  // visible and can be assigned a product from the dashboard.
  const enriched = reviews.map((r) => {
    const shopifyProductId = r.product?.shopifyProductId || null;
    return {
      ...r,
      possibleSpam: spamSignals(r).possibleSpam,
      storefrontProductId: shopifyProductId || "unassigned",
      productTitle: shopifyProductId ? (products[shopifyProductId]?.title || "Unknown Product") : "Unassigned",
      productImage: shopifyProductId ? products[shopifyProductId]?.image : null,
    };
  });

  const grouped = {};
  // Always show the Unassigned group first so it can't be missed.
  grouped.unassigned = {
    productId: "unassigned",
    productTitle: "Unassigned",
    productImage: null,
    reviews: [],
  };
  for (const r of enriched) {
    if (!grouped[r.storefrontProductId]) {
      grouped[r.storefrontProductId] = {
        productId: r.storefrontProductId,
        productTitle: r.productTitle,
        productImage: r.productImage,
        reviews: [],
      };
    }
    grouped[r.storefrontProductId].reviews.push(r);
  }
  if (grouped.unassigned.reviews.length === 0) delete grouped.unassigned;

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [total, approvedCount, pendingCount, rejectedCount, allCount, ratingGroups, newThisWeek] = await Promise.all([
    db.review.count({ where }),
    db.review.count({ where: { storeId: store.id, status: "approved" } }),
    db.review.count({ where: { storeId: store.id, status: "pending" } }),
    db.review.count({ where: { storeId: store.id, status: "rejected" } }),
    db.review.count({ where: { storeId: store.id } }),
    db.review.groupBy({ by: ["rating"], where: { storeId: store.id, status: "approved" }, _count: { rating: true } }),
    db.review.count({ where: { storeId: store.id, createdAt: { gte: sevenDaysAgo } } }),
  ]);

  // Rating breakdown (bar chart) is scoped to approved reviews only — same
  // population a "4.8 average" claim should be based on for the storefront.
  const ratingBreakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  ratingGroups.forEach((g) => { ratingBreakdown[g.rating] = g._count.rating; });
  const avgRating = approvedCount
    ? Object.entries(ratingBreakdown).reduce((sum, [star, count]) => sum + Number(star) * count, 0) / approvedCount
    : 0;

  return {
    showPromos, getStartedDismissed,
    shopLocale,
    grouped: Object.values(grouped),
    total, page, limit,
    allCount, approvedCount, pendingCount, rejectedCount,
    ratingBreakdown, avgRating, newThisWeek,
    tab, search, filters, searchProductIds: matchedProductIds,
    autoPublish: store.autoPublish,
    shop: session.shop, apiKey: process.env.SHOPIFY_API_KEY || "",
    metrics: await getOverviewMetrics(store.id, { days: normalizeRange(url.searchParams.get("range")) }),
    setupFacts: await getSetupFacts(session.shop, store.id),
    isPro: await hasAdvancedAccess(session.shop), aiEnabled: await isAiConfigured(session.shop),
    insightReport: await getLatestReport(session.shop),
  };
};

/* ─────────────────────────────────────────
   ACTION
───────────────────────────────────────── */
export const action = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const formData = await request.formData();
  const actionType = formData.get("actionType");
  const id = Number(formData.get("id"));
  const comment = formData.get("comment");

  const store = await db.store.findUnique({
    where: { shop: session.shop },
    select: { id: true },
  });

  // Products whose rating metafields this action may change. Read before
  // the change, since a delete or a product move takes the link away.
  const ratingProducts = [];
  const touchRatings = async (where) => { if (store) ratingProducts.push(...(await productIdsOf(where))); };

  // Text for the success toast the page shows once the action finishes.
  let message = "Changes saved";
  const bulkVerb = { approve: "approved", reject: "rejected", delete: "deleted", homeAdd: "tagged Home", homeRemove: "removed from Home" };
  // Adds or removes the "Home" tag (Homepage Reviews widget) on every review
  // matching `where`, keeping each review's other tags.
  const setHomeTag = async (where, add) => {
    const rows = await db.review.findMany({ where, select: { id: true, tags: true } });
    const byTags = new Map();
    const changed = [];
    for (const r of rows) {
      const list = String(r.tags || "").split(",").map((x) => x.trim()).filter(Boolean);
      const has = list.includes("Home");
      if (add === has) continue;
      const next = add ? [...list, "Home"].join(",") : list.filter((x) => x !== "Home").join(",");
      const key = next || "";
      if (!byTags.has(key)) byTags.set(key, []);
      byTags.get(key).push(r.id);
      changed.push({ reviewId: r.id, before: r.tags || null, after: next || null });
    }
    for (const [tags, ids] of byTags) {
      await db.review.updateMany({ where: { id: { in: ids }, storeId: store.id }, data: { tags: tags || null } });
    }
    await logReviewEvents(changed.map((c) => ({ reviewId: c.reviewId, action: "tagged", note: add ? "Bulk: added Home tag" : "Bulk: removed Home tag" })));
    return changed.length;
  };

  if (actionType === "dismissGetStarted") {
    message = "Setup guide hidden";
    await db.store.updateMany({ where: { shop: session.shop }, data: { getStartedDismissed: true } }).catch(() => {});
  }
  if (actionType === "approve" && store) {
    message = "Review approved";
    await touchRatings({ id, storeId: store.id });
    const res = await db.review.updateMany({ where: { id, storeId: store.id }, data: { status: "approved", hideReason: null } });
    if (res.count) await logReviewEvent(id, "approved");
    // Fire "Review Approved" integration events (Klaviyo, Mailchimp, Shopify Flow)
    const approved = await db.review.findFirst({ where: { id, storeId: store.id }, select: { email: true, rating: true, comment: true, customer: true, product: { select: { shopifyProductId: true } } } });
    if (approved?.email) {
      notifyIntegrations(session.shop, {
        metricName: "Review Approved",
        email: approved.email,
        properties: { rating: approved.rating, comment: approved.comment, customer: approved.customer, productId: approved.product?.shopifyProductId, status: "approved" },
      }).catch((e) => console.error("[approve] notifyIntegrations failed:", e.message));
    }
  }
  if (actionType === "reject" && store) {
    message = "Review rejected";
    const hideReason = formData.get("hideReason");
    await touchRatings({ id, storeId: store.id });
    const res = await db.review.updateMany({
      where: { id, storeId: store.id },
      data: { status: "rejected", hideReason: hideReason ? String(hideReason) : null },
    });
    if (res.count) await logReviewEvent(id, "rejected", { note: hideReason ? String(hideReason) : null });
  }
  if (actionType === "delete" && store) {
    message = "Review deleted";
    await touchRatings({ id, storeId: store.id });
    await db.review.deleteMany({ where: { id, storeId: store.id } });
  }
  if (actionType === "edit" && store) {
    message = "Review updated";
    const before = await db.review.findFirst({ where: { id, storeId: store.id }, select: { comment: true } });
    const after = normalizeComment(comment);
    await db.review.updateMany({ where: { id, storeId: store.id }, data: { comment: after } });
    if (before && before.comment !== after) await logReviewEvent(id, "edited", { before: before.comment, after });
  }
  if (actionType === "reply" && store) {
    const reply = String(formData.get("reply") || "").trim();
    message = reply ? "Reply saved" : "Reply removed";
    const before = await db.review.findFirst({ where: { id, storeId: store.id }, select: { reply: true } });
    await db.review.updateMany({
      where: { id, storeId: store.id },
      data: reply ? { reply, repliedAt: new Date() } : { reply: null, repliedAt: null },
    });
    if (before && (before.reply || "") !== reply) {
      await logReviewEvent(id, reply ? "replied" : "reply_removed", { before: before.reply, after: reply || null });
    }
  }
  if (actionType === "tag" && store) {
    const tags = String(formData.get("tags") || "").trim();
    message = "Tags saved";
    const before = await db.review.findFirst({ where: { id, storeId: store.id }, select: { tags: true } });
    await db.review.updateMany({ where: { id, storeId: store.id }, data: { tags: tags || null } });
    if (before && (before.tags || "") !== tags) await logReviewEvent(id, "tagged", { before: before.tags, after: tags || null });
  }
  if (actionType === "bulk" && store) {
    const ids = JSON.parse(String(formData.get("ids") || "[]")).map(Number).filter(Number.isFinite);
    const bulkAction = formData.get("bulkAction");
    message = `${ids.length} review${ids.length === 1 ? "" : "s"} ${bulkVerb[bulkAction] || "updated"}`;
    if (ids.length) {
      if (["approve", "reject", "delete"].includes(bulkAction)) await touchRatings({ id: { in: ids }, storeId: store.id });
      if (bulkAction === "approve" || bulkAction === "reject") {
        const owned = await idsForWhere({ id: { in: ids }, storeId: store.id });
        await db.review.updateMany({
          where: { id: { in: ids }, storeId: store.id },
          data: bulkAction === "approve" ? { status: "approved", hideReason: null } : { status: "rejected" },
        });
        await logReviewEvents(owned.map((reviewId) => ({ reviewId, action: bulkVerb[bulkAction], note: "Bulk action" })));
      } else if (bulkAction === "delete") {
        await db.review.deleteMany({ where: { id: { in: ids }, storeId: store.id } });
      } else if (bulkAction === "homeAdd" || bulkAction === "homeRemove") {
        const n = await setHomeTag({ id: { in: ids }, storeId: store.id }, bulkAction === "homeAdd");
        message = `${n} review${n === 1 ? "" : "s"} ${bulkVerb[bulkAction]}`;
      }
    }
  }
  // Bulk action across ALL pages matching the current tab/search filter
  if (actionType === "bulkAll" && store) {
    const bulkAction = formData.get("bulkAction");
    message = `All matching reviews ${bulkVerb[bulkAction] || "updated"}`;
    const filterTab    = formData.get("filterTab")    || "all";
    const filterSearch = formData.get("filterSearch") || "";
    let filterValues = {};
    try { filterValues = JSON.parse(String(formData.get("filters") || "{}")); } catch { filterValues = {}; }
    const productIds = String(formData.get("productIds") || "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
    const where = buildReviewWhere(store.id, { tab: filterTab, search: filterSearch, filters: filterValues, productIds });
    if (["approve", "reject", "delete"].includes(bulkAction)) await touchRatings(where);
    if (bulkAction === "approve" || bulkAction === "reject") {
      const affected = await idsForWhere(where);
      const res = await db.review.updateMany({
        where,
        data: bulkAction === "approve" ? { status: "approved", hideReason: null } : { status: "rejected" },
      });
      message = `${res.count} review${res.count === 1 ? "" : "s"} ${bulkVerb[bulkAction]}`;
      await logReviewEvents(affected.map((reviewId) => ({ reviewId, action: bulkVerb[bulkAction], note: "Bulk action (all pages)" })));
    } else if (bulkAction === "delete") {
      await db.review.deleteMany({ where });
    } else if (bulkAction === "homeAdd" || bulkAction === "homeRemove") {
      const n = await setHomeTag(where, bulkAction === "homeAdd");
      message = `${n} review${n === 1 ? "" : "s"} ${bulkVerb[bulkAction]}`;
    }
  }
  // Assign one product to many reviews at once — same picker as the
  // per-review "Assign/Change Product" button, just applied in bulk.
  if (actionType === "bulkAssignProduct" && store) {
    const ids = JSON.parse(String(formData.get("ids") || "[]")).map(Number).filter(Number.isFinite);
    const shopifyProductId = normalizeProductId(formData.get("shopifyProductId"));
    if (!ids.length || !shopifyProductId) return { ok: false, message: "Select a product to assign." };
    const newProductId = await ensureProduct(store.id, shopifyProductId);
    await touchRatings({ id: { in: ids }, storeId: store.id });
    ratingProducts.push(newProductId);
    await db.review.updateMany({ where: { id: { in: ids }, storeId: store.id }, data: { productId: newProductId } });
    message = `Product assigned to ${ids.length} review${ids.length === 1 ? "" : "s"}`;
  }
  if (actionType === "toggleAutoPublish") {
    const autoPublish = formData.get("autoPublish") === "true";
    message = autoPublish ? "New reviews will be published automatically" : "New reviews will wait for your approval";
    await db.store.upsert({
      where: { shop: session.shop },
      update: { autoPublish },
      create: { shop: session.shop, autoPublish },
    });
  }
  // Assign or change which product a review belongs to.
  if (actionType === "assignProduct" && store) {
    const shopifyProductId = normalizeProductId(formData.get("shopifyProductId"));
    if (!shopifyProductId) return { ok: false, message: "Select a product to assign." };
    const newProductId = await ensureProduct(store.id, shopifyProductId);
    await touchRatings({ id, storeId: store.id });
    ratingProducts.push(newProductId);
    const res = await db.review.updateMany({ where: { id, storeId: store.id }, data: { productId: newProductId } });
    if (res.count) await logReviewEvent(id, "product_assigned", { after: shopifyProductId });
    message = "Product assigned";
  }
  if (actionType === "import") {
    const rows = JSON.parse(String(formData.get("rows") || "[]"));
    if (!rows.length) return { ok: false, message: "There are no reviews to import in that file." };
    message = `${rows.length} review${rows.length === 1 ? "" : "s"} imported`;
    const importStore = await ensureStore(session.shop);
    for (const row of rows) {
      // No product ID? Import anyway with productId left unassigned — it'll
      // show up under "Unassigned" in the dashboard for the merchant to pick
      // a product for later. Tag it "Home" so the Homepage Reviews widget
      // (which filters on this tag) picks it up.
      const productId = await ensureProduct(importStore.id, row.productid || row.productId);
      if (productId) ratingProducts.push(productId);
      const createdAt = normalizeImportDate(row.date);
      await db.review.create({
        data: {
          storeId:  importStore.id,
          productId,
          customer: normalizeCustomer(row.customer),
          email:    normalizeEmail(row.email),
          rating:   normalizeRating(row.rating),
          title:    row.title ? normalizeComment(row.title) : null,
          comment:  normalizeComment(row.comment),
          status:   normalizeStatus(row.status),
          source:   "imported",
          // Only when the other app's export says it was a verified buyer.
          isVerified: row.verified === true || row.verified === "true",
          tags:     productId ? null : "Home",
          mediaUrl:  row.mediaUrl  || null,
          mediaType: row.mediaType || null,
          fileName:  row.fileName  || null,
          ...(createdAt ? { createdAt } : {}),
        },
      });
    }
  }

  if (ratingProducts.length) queueRatingSync(session.shop, [...new Set(ratingProducts)]);

  // Return instead of redirecting so the page can confirm what happened; the
  // loader re-runs on its own and the current tab / search / page are kept.
  return { ok: true, message };
};

/* ─────────────────────────────────────────
   TRANSLATIONS
───────────────────────────────────────── */
const TRANSLATIONS = {
  en: {
    label: "English",
    pageTitle: "Product Reviews",
    pageSubtitle: "Manage, moderate and export customer feedback",
    installWidget: "Install Widget",
    installing: "Installing...",
    import: "Import",
    exportCSV: "Export CSV",
    totalReviews: "Total Reviews",
    approved: "Approved",
    pending: "Pending",
    rejected: "Rejected",
    allReviews: "All Reviews",
    searchPlaceholder: "Search customer, email or comment…",
    search: "Search",
    customer: "Customer",
    rating: "Rating",
    comment: "Comment",
    status: "Status",
    date: "Date",
    actions: "Actions",
    approve: "Approve",
    reject: "Reject",
    noReviews: "No reviews found for the current filter.",
    prev: "← Prev",
    next: "Next →",
    page: "Page",
    of: "of",
    reviews: "reviews",
    review: "review",
    importTitle: "Import Reviews",
    importSubtitle: "Upload a CSV from any supported review app — format is detected automatically.",
    chooseFile: "Choose CSV file",
    changeFile: "Change file",
    cancel: "Cancel",
    widgetInstalled: "Widget Installed Successfully!",
    widgetSubtitle: "Now add the review widget to your product pages by following these steps:",
    gotIt: "Got it! Close",
  },
  hi: {
    label: "हिंदी",
    pageTitle: "उत्पाद समीक्षाएँ",
    pageSubtitle: "ग्राहक प्रतिक्रिया प्रबंधित करें और निर्यात करें",
    installWidget: "विजेट इंस्टॉल करें",
    installing: "इंस्टॉल हो रहा है...",
    import: "आयात करें",
    exportCSV: "CSV निर्यात करें",
    totalReviews: "कुल समीक्षाएँ",
    approved: "स्वीकृत",
    pending: "लंबित",
    rejected: "अस्वीकृत",
    allReviews: "सभी समीक्षाएँ",
    searchPlaceholder: "ग्राहक, ईमेल या टिप्पणी खोजें…",
    search: "खोजें",
    customer: "ग्राहक",
    rating: "रेटिंग",
    comment: "टिप्पणी",
    status: "स्थिति",
    date: "तारीख",
    actions: "क्रियाएँ",
    approve: "स्वीकृत करें",
    reject: "अस्वीकृत करें",
    noReviews: "वर्तमान फ़िल्टर के लिए कोई समीक्षा नहीं मिली।",
    prev: "← पिछला",
    next: "अगला →",
    page: "पृष्ठ",
    of: "में से",
    reviews: "समीक्षाएँ",
    review: "समीक्षा",
    importTitle: "समीक्षाएँ आयात करें",
    importSubtitle: "किसी भी समर्थित ऐप से CSV अपलोड करें — प्रारूप स्वचालित रूप से पहचाना जाएगा।",
    chooseFile: "CSV फ़ाइल चुनें",
    changeFile: "फ़ाइल बदलें",
    cancel: "रद्द करें",
    widgetInstalled: "विजेट सफलतापूर्वक इंस्टॉल हो गया!",
    widgetSubtitle: "अब इन चरणों का पालन करके अपने उत्पाद पृष्ठों पर समीक्षा विजेट जोड़ें:",
    gotIt: "समझ गया! बंद करें",
  },
  es: {
    label: "Español",
    pageTitle: "Reseñas de Productos",
    pageSubtitle: "Gestiona, modera y exporta comentarios de clientes",
    installWidget: "Instalar Widget",
    installing: "Instalando...",
    import: "Importar",
    exportCSV: "Exportar CSV",
    totalReviews: "Total de Reseñas",
    approved: "Aprobado",
    pending: "Pendiente",
    rejected: "Rechazado",
    allReviews: "Todas las Reseñas",
    searchPlaceholder: "Buscar cliente, correo o comentario…",
    search: "Buscar",
    customer: "Cliente",
    rating: "Calificación",
    comment: "Comentario",
    status: "Estado",
    date: "Fecha",
    actions: "Acciones",
    approve: "Aprobar",
    reject: "Rechazar",
    noReviews: "No se encontraron reseñas para el filtro actual.",
    prev: "← Anterior",
    next: "Siguiente →",
    page: "Página",
    of: "de",
    reviews: "reseñas",
    review: "reseña",
    importTitle: "Importar Reseñas",
    importSubtitle: "Sube un CSV de cualquier app compatible — el formato se detecta automáticamente.",
    chooseFile: "Elegir archivo CSV",
    changeFile: "Cambiar archivo",
    cancel: "Cancelar",
    widgetInstalled: "¡Widget Instalado Exitosamente!",
    widgetSubtitle: "Ahora agrega el widget de reseñas a tus páginas de productos siguiendo estos pasos:",
    gotIt: "¡Entendido! Cerrar",
  },
  fr: {
    label: "Français",
    pageTitle: "Avis sur les Produits",
    pageSubtitle: "Gérez, modérez et exportez les avis clients",
    installWidget: "Installer le Widget",
    installing: "Installation...",
    import: "Importer",
    exportCSV: "Exporter CSV",
    totalReviews: "Total des Avis",
    approved: "Approuvé",
    pending: "En attente",
    rejected: "Rejeté",
    allReviews: "Tous les Avis",
    searchPlaceholder: "Rechercher client, email ou commentaire…",
    search: "Rechercher",
    customer: "Client",
    rating: "Note",
    comment: "Commentaire",
    status: "Statut",
    date: "Date",
    actions: "Actions",
    approve: "Approuver",
    reject: "Rejeter",
    noReviews: "Aucun avis trouvé pour le filtre actuel.",
    prev: "← Précédent",
    next: "Suivant →",
    page: "Page",
    of: "sur",
    reviews: "avis",
    review: "avis",
    importTitle: "Importer des Avis",
    importSubtitle: "Téléchargez un CSV depuis n'importe quelle app compatible — le format est détecté automatiquement.",
    chooseFile: "Choisir un fichier CSV",
    changeFile: "Changer de fichier",
    cancel: "Annuler",
    widgetInstalled: "Widget Installé avec Succès !",
    widgetSubtitle: "Ajoutez maintenant le widget d'avis à vos pages produits en suivant ces étapes :",
    gotIt: "Compris ! Fermer",
  },
  de: {
    label: "Deutsch",
    pageTitle: "Produktbewertungen",
    pageSubtitle: "Kundenfeedback verwalten, moderieren und exportieren",
    installWidget: "Widget installieren",
    installing: "Wird installiert...",
    import: "Importieren",
    exportCSV: "CSV exportieren",
    totalReviews: "Bewertungen insgesamt",
    approved: "Genehmigt",
    pending: "Ausstehend",
    rejected: "Abgelehnt",
    allReviews: "Alle Bewertungen",
    searchPlaceholder: "Kunde, E-Mail oder Kommentar suchen…",
    search: "Suchen",
    customer: "Kunde",
    rating: "Bewertung",
    comment: "Kommentar",
    status: "Status",
    date: "Datum",
    actions: "Aktionen",
    approve: "Genehmigen",
    reject: "Ablehnen",
    noReviews: "Keine Bewertungen für den aktuellen Filter gefunden.",
    prev: "← Zurück",
    next: "Weiter →",
    page: "Seite",
    of: "von",
    reviews: "Bewertungen",
    review: "Bewertung",
    importTitle: "Bewertungen importieren",
    importSubtitle: "Laden Sie eine CSV-Datei aus jeder unterstützten Bewertungs-App hoch — das Format wird automatisch erkannt.",
    chooseFile: "CSV-Datei auswählen",
    changeFile: "Datei ändern",
    cancel: "Abbrechen",
    widgetInstalled: "Widget erfolgreich installiert!",
    widgetSubtitle: "Fügen Sie nun das Bewertungs-Widget mit folgenden Schritten zu Ihren Produktseiten hinzu:",
    gotIt: "Verstanden! Schließen",
  },
  it: {
    label: "Italiano",
    pageTitle: "Recensioni Prodotti",
    pageSubtitle: "Gestisci, modera ed esporta i feedback dei clienti",
    installWidget: "Installa Widget",
    installing: "Installazione in corso...",
    import: "Importa",
    exportCSV: "Esporta CSV",
    totalReviews: "Recensioni Totali",
    approved: "Approvata",
    pending: "In attesa",
    rejected: "Rifiutata",
    allReviews: "Tutte le Recensioni",
    searchPlaceholder: "Cerca cliente, email o commento…",
    search: "Cerca",
    customer: "Cliente",
    rating: "Valutazione",
    comment: "Commento",
    status: "Stato",
    date: "Data",
    actions: "Azioni",
    approve: "Approva",
    reject: "Rifiuta",
    noReviews: "Nessuna recensione trovata per il filtro attuale.",
    prev: "← Precedente",
    next: "Successivo →",
    page: "Pagina",
    of: "di",
    reviews: "recensioni",
    review: "recensione",
    importTitle: "Importa Recensioni",
    importSubtitle: "Carica un CSV da qualsiasi app di recensioni supportata — il formato viene rilevato automaticamente.",
    chooseFile: "Scegli file CSV",
    changeFile: "Cambia file",
    cancel: "Annulla",
    widgetInstalled: "Widget installato con successo!",
    widgetSubtitle: "Ora aggiungi il widget delle recensioni alle tue pagine prodotto seguendo questi passaggi:",
    gotIt: "Capito! Chiudi",
  },
  pt: {
    label: "Português",
    pageTitle: "Avaliações de Produtos",
    pageSubtitle: "Gerencie, modere e exporte o feedback dos clientes",
    installWidget: "Instalar Widget",
    installing: "Instalando...",
    import: "Importar",
    exportCSV: "Exportar CSV",
    totalReviews: "Total de Avaliações",
    approved: "Aprovada",
    pending: "Pendente",
    rejected: "Rejeitada",
    allReviews: "Todas as Avaliações",
    searchPlaceholder: "Buscar cliente, e-mail ou comentário…",
    search: "Buscar",
    customer: "Cliente",
    rating: "Classificação",
    comment: "Comentário",
    status: "Status",
    date: "Data",
    actions: "Ações",
    approve: "Aprovar",
    reject: "Rejeitar",
    noReviews: "Nenhuma avaliação encontrada para o filtro atual.",
    prev: "← Anterior",
    next: "Próximo →",
    page: "Página",
    of: "de",
    reviews: "avaliações",
    review: "avaliação",
    importTitle: "Importar Avaliações",
    importSubtitle: "Envie um CSV de qualquer app de avaliações compatível — o formato é detectado automaticamente.",
    chooseFile: "Escolher arquivo CSV",
    changeFile: "Alterar arquivo",
    cancel: "Cancelar",
    widgetInstalled: "Widget instalado com sucesso!",
    widgetSubtitle: "Agora adicione o widget de avaliações às suas páginas de produto seguindo estas etapas:",
    gotIt: "Entendi! Fechar",
  },
  nl: {
    label: "Nederlands",
    pageTitle: "Productrecensies",
    pageSubtitle: "Beheer, modereer en exporteer klantfeedback",
    installWidget: "Widget installeren",
    installing: "Installeren...",
    import: "Importeren",
    exportCSV: "CSV exporteren",
    totalReviews: "Totaal aantal recensies",
    approved: "Goedgekeurd",
    pending: "In behandeling",
    rejected: "Afgewezen",
    allReviews: "Alle recensies",
    searchPlaceholder: "Zoek klant, e-mail of opmerking…",
    search: "Zoeken",
    customer: "Klant",
    rating: "Beoordeling",
    comment: "Opmerking",
    status: "Status",
    date: "Datum",
    actions: "Acties",
    approve: "Goedkeuren",
    reject: "Afwijzen",
    noReviews: "Geen recensies gevonden voor het huidige filter.",
    prev: "← Vorige",
    next: "Volgende →",
    page: "Pagina",
    of: "van",
    reviews: "recensies",
    review: "recensie",
    importTitle: "Recensies importeren",
    importSubtitle: "Upload een CSV vanuit elke ondersteunde recensie-app — het formaat wordt automatisch herkend.",
    chooseFile: "CSV-bestand kiezen",
    changeFile: "Bestand wijzigen",
    cancel: "Annuleren",
    widgetInstalled: "Widget succesvol geïnstalleerd!",
    widgetSubtitle: "Voeg nu de recensiewidget toe aan je productpagina's met deze stappen:",
    gotIt: "Begrepen! Sluiten",
  },
  ar: {
    label: "العربية",
    pageTitle: "تقييمات المنتجات",
    pageSubtitle: "إدارة وتعديل وتصدير ملاحظات العملاء",
    installWidget: "تثبيت الودجت",
    installing: "جاري التثبيت...",
    import: "استيراد",
    exportCSV: "تصدير CSV",
    totalReviews: "إجمالي التقييمات",
    approved: "مقبول",
    pending: "قيد الانتظار",
    rejected: "مرفوض",
    allReviews: "جميع التقييمات",
    searchPlaceholder: "البحث عن العميل أو البريد الإلكتروني أو التعليق…",
    search: "بحث",
    customer: "العميل",
    rating: "التقييم",
    comment: "التعليق",
    status: "الحالة",
    date: "التاريخ",
    actions: "الإجراءات",
    approve: "قبول",
    reject: "رفض",
    noReviews: "لم يتم العثور على تقييمات لهذا الفلتر.",
    prev: "← السابق",
    next: "التالي →",
    page: "صفحة",
    of: "من",
    reviews: "تقييمات",
    review: "تقييم",
    importTitle: "استيراد التقييمات",
    importSubtitle: "قم بتحميل ملف CSV من أي تطبيق تقييمات مدعوم — يتم اكتشاف التنسيق تلقائيًا.",
    chooseFile: "اختر ملف CSV",
    changeFile: "تغيير الملف",
    cancel: "إلغاء",
    widgetInstalled: "تم تثبيت الودجت بنجاح!",
    widgetSubtitle: "أضف الآن ودجت التقييمات إلى صفحات منتجاتك باتباع هذه الخطوات:",
    gotIt: "حسنًا! إغلاق",
  },
  zh: {
    label: "中文",
    pageTitle: "产品评论",
    pageSubtitle: "管理、审核并导出客户反馈",
    installWidget: "安装小工具",
    installing: "正在安装...",
    import: "导入",
    exportCSV: "导出 CSV",
    totalReviews: "评论总数",
    approved: "已批准",
    pending: "待处理",
    rejected: "已拒绝",
    allReviews: "所有评论",
    searchPlaceholder: "搜索客户、邮箱或评论内容…",
    search: "搜索",
    customer: "客户",
    rating: "评分",
    comment: "评论",
    status: "状态",
    date: "日期",
    actions: "操作",
    approve: "批准",
    reject: "拒绝",
    noReviews: "当前筛选条件下未找到评论。",
    prev: "← 上一页",
    next: "下一页 →",
    page: "第",
    of: "/ 共",
    reviews: "条评论",
    review: "条评论",
    importTitle: "导入评论",
    importSubtitle: "从任何受支持的评论应用上传 CSV 文件 — 格式将自动识别。",
    chooseFile: "选择 CSV 文件",
    changeFile: "更改文件",
    cancel: "取消",
    widgetInstalled: "小工具安装成功！",
    widgetSubtitle: "现在请按照以下步骤将评论小工具添加到您的产品页面：",
    gotIt: "知道了！关闭",
  },
  ja: {
    label: "日本語",
    pageTitle: "商品レビュー",
    pageSubtitle: "顧客フィードバックの管理・承認・エクスポート",
    installWidget: "ウィジェットをインストール",
    installing: "インストール中...",
    import: "インポート",
    exportCSV: "CSVを書き出す",
    totalReviews: "レビュー総数",
    approved: "承認済み",
    pending: "保留中",
    rejected: "拒否",
    allReviews: "すべてのレビュー",
    searchPlaceholder: "顧客名、メール、コメントを検索…",
    search: "検索",
    customer: "顧客",
    rating: "評価",
    comment: "コメント",
    status: "状態",
    date: "日付",
    actions: "操作",
    approve: "承認",
    reject: "拒否",
    noReviews: "現在のフィルターに一致するレビューはありません。",
    prev: "← 前へ",
    next: "次へ →",
    page: "ページ",
    of: "/ 全",
    reviews: "件のレビュー",
    review: "件のレビュー",
    importTitle: "レビューをインポート",
    importSubtitle: "対応するレビューアプリからCSVをアップロードしてください — 形式は自動的に検出されます。",
    chooseFile: "CSVファイルを選択",
    changeFile: "ファイルを変更",
    cancel: "キャンセル",
    widgetInstalled: "ウィジェットのインストールが完了しました！",
    widgetSubtitle: "次の手順に従って、商品ページにレビューウィジェットを追加してください：",
    gotIt: "了解しました！閉じる",
  },
  ru: {
    label: "Русский",
    pageTitle: "Отзывы о товарах",
    pageSubtitle: "Управляйте, модерируйте и экспортируйте отзывы клиентов",
    installWidget: "Установить виджет",
    installing: "Установка...",
    import: "Импорт",
    exportCSV: "Экспорт CSV",
    totalReviews: "Всего отзывов",
    approved: "Одобрено",
    pending: "На рассмотрении",
    rejected: "Отклонено",
    allReviews: "Все отзывы",
    searchPlaceholder: "Поиск по клиенту, email или комментарию…",
    search: "Поиск",
    customer: "Клиент",
    rating: "Оценка",
    comment: "Комментарий",
    status: "Статус",
    date: "Дата",
    actions: "Действия",
    approve: "Одобрить",
    reject: "Отклонить",
    noReviews: "По текущему фильтру отзывов не найдено.",
    prev: "← Назад",
    next: "Далее →",
    page: "Страница",
    of: "из",
    reviews: "отзывов",
    review: "отзыв",
    importTitle: "Импорт отзывов",
    importSubtitle: "Загрузите CSV из любого поддерживаемого приложения отзывов — формат определяется автоматически.",
    chooseFile: "Выбрать файл CSV",
    changeFile: "Изменить файл",
    cancel: "Отмена",
    widgetInstalled: "Виджет успешно установлен!",
    widgetSubtitle: "Теперь добавьте виджет отзывов на страницы товаров, выполнив следующие шаги:",
    gotIt: "Понятно! Закрыть",
  },
  tr: {
    label: "Türkçe",
    pageTitle: "Ürün Değerlendirmeleri",
    pageSubtitle: "Müşteri geri bildirimlerini yönetin, denetleyin ve dışa aktarın",
    installWidget: "Widget'ı Yükle",
    installing: "Yükleniyor...",
    import: "İçe Aktar",
    exportCSV: "CSV Dışa Aktar",
    totalReviews: "Toplam Değerlendirme",
    approved: "Onaylandı",
    pending: "Beklemede",
    rejected: "Reddedildi",
    allReviews: "Tüm Değerlendirmeler",
    searchPlaceholder: "Müşteri, e-posta veya yorum ara…",
    search: "Ara",
    customer: "Müşteri",
    rating: "Puan",
    comment: "Yorum",
    status: "Durum",
    date: "Tarih",
    actions: "İşlemler",
    approve: "Onayla",
    reject: "Reddet",
    noReviews: "Geçerli filtre için değerlendirme bulunamadı.",
    prev: "← Önceki",
    next: "Sonraki →",
    page: "Sayfa",
    of: "/",
    reviews: "değerlendirme",
    review: "değerlendirme",
    importTitle: "Değerlendirmeleri İçe Aktar",
    importSubtitle: "Desteklenen herhangi bir değerlendirme uygulamasından CSV yükleyin — biçim otomatik olarak algılanır.",
    chooseFile: "CSV dosyası seç",
    changeFile: "Dosyayı değiştir",
    cancel: "İptal",
    widgetInstalled: "Widget başarıyla yüklendi!",
    widgetSubtitle: "Şimdi şu adımları izleyerek değerlendirme widget'ını ürün sayfalarınıza ekleyin:",
    gotIt: "Anladım! Kapat",
  },
  pl: {
    label: "Polski",
    pageTitle: "Opinie o Produktach",
    pageSubtitle: "Zarządzaj, moderuj i eksportuj opinie klientów",
    installWidget: "Zainstaluj Widget",
    installing: "Instalowanie...",
    import: "Importuj",
    exportCSV: "Eksportuj CSV",
    totalReviews: "Łączna liczba opinii",
    approved: "Zatwierdzona",
    pending: "Oczekująca",
    rejected: "Odrzucona",
    allReviews: "Wszystkie opinie",
    searchPlaceholder: "Szukaj klienta, e-maila lub komentarza…",
    search: "Szukaj",
    customer: "Klient",
    rating: "Ocena",
    comment: "Komentarz",
    status: "Status",
    date: "Data",
    actions: "Akcje",
    approve: "Zatwierdź",
    reject: "Odrzuć",
    noReviews: "Nie znaleziono opinii dla bieżącego filtra.",
    prev: "← Wstecz",
    next: "Dalej →",
    page: "Strona",
    of: "z",
    reviews: "opinii",
    review: "opinia",
    importTitle: "Importuj opinie",
    importSubtitle: "Wczytaj plik CSV z dowolnej obsługiwanej aplikacji do opinii — format jest wykrywany automatycznie.",
    chooseFile: "Wybierz plik CSV",
    changeFile: "Zmień plik",
    cancel: "Anuluj",
    widgetInstalled: "Widget został pomyślnie zainstalowany!",
    widgetSubtitle: "Teraz dodaj widget opinii do swoich stron produktów, wykonując te kroki:",
    gotIt: "Rozumiem! Zamknij",
  },
  ko: {
    label: "한국어",
    pageTitle: "상품 리뷰",
    pageSubtitle: "고객 피드백을 관리, 검토 및 내보내기",
    installWidget: "위젯 설치",
    installing: "설치 중...",
    import: "가져오기",
    exportCSV: "CSV 내보내기",
    totalReviews: "총 리뷰 수",
    approved: "승인됨",
    pending: "대기 중",
    rejected: "거부됨",
    allReviews: "모든 리뷰",
    searchPlaceholder: "고객, 이메일 또는 댓글 검색…",
    search: "검색",
    customer: "고객",
    rating: "평점",
    comment: "댓글",
    status: "상태",
    date: "날짜",
    actions: "작업",
    approve: "승인",
    reject: "거부",
    noReviews: "현재 필터에 대한 리뷰가 없습니다.",
    prev: "← 이전",
    next: "다음 →",
    page: "페이지",
    of: "/",
    reviews: "리뷰",
    review: "리뷰",
    importTitle: "리뷰 가져오기",
    importSubtitle: "지원되는 리뷰 앱에서 CSV를 업로드하세요 — 형식이 자동으로 감지됩니다.",
    chooseFile: "CSV 파일 선택",
    changeFile: "파일 변경",
    cancel: "취소",
    widgetInstalled: "위젯이 성공적으로 설치되었습니다!",
    widgetSubtitle: "다음 단계를 따라 리뷰 위젯을 상품 페이지에 추가하세요:",
    gotIt: "확인! 닫기",
  },
};

/* ─────────────────────────────────────────
   TOKENS (used by ImportModal / ReviewRow / ProductPicker)
   Page-level design tokens live in `D` further down.
───────────────────────────────────────── */
const C = {
  bg: "#F1F1F1", surface: "#ffffff", border: "#e3e3e3",
  text: BRAND.navy, muted: "#5C5F62",
  accent: BRAND.blue, accentLt: BRAND.blueLight,
  green: "#1f7a4d", greenLt: "#e7f4ec",
  amber: "#8A5A00", amberLt: "#f7f0e2",
  red:   "#a5423b", redLt:   "#f7eae8",
  onAccent: BRAND.onBlue, accentText: BRAND.blueText,
};

/* ─────────────────────────────────────────
   IMPORT MODAL
───────────────────────────────────────── */
function ImportModal({ onClose, onImport, t }) {
  const fileRef = useRef();
  const [preview, setPreview]     = useState([]);
  const [error, setError]         = useState("");
  const [detected, setDetected]   = useState("");
  const [totalRows, setTotalRows] = useState(0);

  const parseCSVLine = (line) => {
    const values = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
        else inQuotes = !inQuotes;
        continue;
      }
      if (char === "," && !inQuotes) { values.push(current.trim()); current = ""; continue; }
      current += char;
    }
    values.push(current.trim());
    return values.map((v) => v.replace(/\r$/, ""));
  };

  // Normalize "Reviewer Name", "reviewer.name", "reviewer_name" etc. to the
  // same key so every export's header spelling lines up with FIELD_ALIASES.
  const normalizeHeader = (h) =>
    h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

  const parseCSV = (text) => {
    const lines = text.trim().split(/\r?\n/).filter(Boolean);
    const headers = parseCSVLine(lines[0]).map(normalizeHeader);
    const rows = lines.slice(1).map((line) => {
      const vals = parseCSVLine(line);
      const row  = {};
      headers.forEach((h, i) => (row[h] = vals[i]?.trim() || ""));
      return row;
    });
    return { headers, rows };
  };

  // Every review platform names its export columns differently — instead of
  // hardcoding one column-mapping per platform, we look for the same logical
  // field under any of its common aliases.
  const FIELD_ALIASES = {
    customer:  ["customer", "reviewer_name", "author", "name", "user_display_name", "username", "full_name", "reviewer"],
    email:     ["email", "reviewer_email", "user_email", "customer_email"],
    productId: ["product_id", "productid", "product_sku", "productsku", "sku", "external_id"],
    rating:    ["rating", "score", "review_score", "stars", "star_rating"],
    title:     ["title", "review_title", "headline", "subject"],
    comment:   ["comment", "body", "content", "message", "review", "review_content", "review_text", "review_body", "description", "text"],
    status:    ["status", "published", "curated", "approved", "review_state", "state", "verified", "verified_buyer"],
    media:     ["pics", "picture_urls", "pic_urls", "images", "image_urls", "photos", "photo_urls", "videos", "video_urls", "media_urls", "media", "attachments", "photourls", "videourls"],
    date:      ["date", "created_at", "createdat", "review_date", "reviewdate", "date_created", "created", "submitted_at", "posted_at", "review_time", "timestamp"],
    verified:  ["verified", "verified_buyer", "verified_purchase", "verified_purchaser", "is_verified", "verified_order"],
  };

  const pickField = (row, field) => {
    for (const key of FIELD_ALIASES[field]) {
      if (row[key]) return row[key];
    }
    return "";
  };

  const TRUTHY_STATUS = new Set(["true", "1", "yes", "approved", "published", "verified"]);

  // Media columns often hold multiple URLs separated by commas/semicolons/pipes.
  // We import the first one.
  const parseMedia = (raw) => {
    if (!raw) return null;
    const parts = raw.split(/[,;|]+/).map((s) => s.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
    const url = parts.find((p) => /^https?:\/\//i.test(p));
    if (!url) return null;
    const clean = url.split("?")[0];
    const ext = (clean.split(".").pop() || "").toLowerCase();
    const isVideo = ["mp4", "mov", "webm", "m4v", "avi"].includes(ext);
    const mediaType = isVideo
      ? `video/${ext === "mov" ? "quicktime" : ext}`
      : `image/${ext === "jpg" ? "jpeg" : (ext || "jpeg")}`;
    let fileName;
    try { fileName = decodeURIComponent(clean.split("/").pop()); } catch { fileName = clean.split("/").pop(); }
    return { mediaUrl: url, mediaType, fileName: fileName || null };
  };

  // Cosmetic only — picks which badge to show in the UI.
  const detectFormat = (headers) => {
    const set = new Set(headers);
    if (set.has("curated") && (set.has("reviewer_name") || set.has("reviewer_email"))) return "judgeme";
    if (set.has("verified_buyer")) return "loox";
    if (set.has("review_score") || set.has("user_display_name")) return "yotpo";
    if (set.has("author") && (set.has("photourls") || set.has("videourls"))) return "stamped";
    if (set.has("author") && (set.has("product_id") || set.has("productid"))) return "zeppo";
    if (set.has("customer") && (set.has("productid") || set.has("product_id"))) return "native";
    return "generic";
  };

  // A CSV is importable as long as it has some kind of review text —
  // rows without a product import as "Unassigned".
  const isImportable = (headers) => {
    const set = new Set(headers);
    return [...FIELD_ALIASES.comment, ...FIELD_ALIASES.title].some((a) => set.has(a));
  };

  const normalizeRow = (row) => {
    const media = parseMedia(pickField(row, "media"));
    return {
      customer:  pickField(row, "customer") || "Unknown",
      email:     pickField(row, "email"),
      productId: pickField(row, "productId"),
      rating:    pickField(row, "rating") || "5",
      title:     pickField(row, "title"),
      comment:   pickField(row, "comment") || pickField(row, "title") || "",
      status:    TRUTHY_STATUS.has(String(pickField(row, "status")).toLowerCase()) ? "approved" : "pending",
      mediaUrl:  media?.mediaUrl  || "",
      mediaType: media?.mediaType || "",
      fileName:  media?.fileName  || "",
      date:      pickField(row, "date"),
      verified:  ["true", "1", "yes", "y", "verified"].includes(String(pickField(row, "verified") || "").trim().toLowerCase()),
    };
  };

  const handleFile = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!file.name.endsWith(".csv")) { setError("Only .csv files are supported."); return; }
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const { headers, rows } = parseCSV(ev.target.result);
        if (!isImportable(headers)) {
          setError("Could not find a review-text column in this CSV. Make sure the export includes a review title or body/content column.");
          setPreview([]); setDetected(""); setTotalRows(0);
          return;
        }
        const format = detectFormat(headers);
        const normalized = rows.map(normalizeRow);
        setDetected(format); setTotalRows(normalized.length);
        setPreview(normalized.slice(0, 3)); setError("");
      } catch { setError("Failed to parse CSV."); }
    };
    reader.readAsText(file);
  };

  const handleImport = () => {
    const file = fileRef.current?.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const { rows } = parseCSV(ev.target.result);
      const normalized = rows.map(normalizeRow);
      onImport(normalized);
      onClose();
    };
    reader.readAsText(file);
  };

  const FORMAT_META = {
    judgeme: { label: "Judge.me",            color: "#7c3aed", bg: "#ede9fe" },
    loox:    { label: "Loox",                 color: "#be185d", bg: "#fce7f3" },
    yotpo:   { label: "Yotpo",                color: "#1d4ed8", bg: "#dbeafe" },
    stamped: { label: "Stamped",              color: "#c2410c", bg: "#ffedd5" },
    zeppo:   { label: "Zeppo / Okendo",        color: "#0369a1", bg: "#e0f2fe" },
    native:  { label: "Native Export",         color: "#107837", bg: "#dcfce7" },
    generic: { label: "Generic CSV",          color: "#475569", bg: "#f1f5f9" },
  };

  const fmt = FORMAT_META[detected];

  return (
    <div className="tr-dashboard-import-overlay" style={{
      position: "fixed", inset: 0, background: "rgba(0,0,0,.45)",
      display: "flex", alignItems: "center", justifyContent: "center", zIndex: 9999,
    }} onClick={onClose}>
      <div className="tr-dashboard-import-modal" style={{
        background: C.surface, borderRadius: 20, padding: 32, width: 520, maxWidth: "calc(100vw - 32px)",
        maxHeight: "90vh", overflow: "auto", boxSizing: "border-box",
        boxShadow: "0 24px 64px rgba(0,0,0,.22)", position: "relative",
      }} onClick={(e) => e.stopPropagation()}>
        <button className="tr-dashboard-import-close" aria-label="Close" onClick={onClose} style={{
          position: "absolute", top: 14, right: 14, width: 30, height: 30,
          borderRadius: 8, border: "none", background: "#f3f4f6",
          cursor: "pointer", fontSize: 15, color: C.muted,
        }}>✕</button>

        <div className="tr-dashboard-import-title" style={{ fontSize: 20, fontWeight: 600, color: C.text, marginBottom: 6 }}>{t.importTitle}</div>
        <p className="tr-dashboard-import-subtitle" style={{ fontSize: 13, color: C.muted, marginBottom: 14 }}>{t.importSubtitle}</p>

        <div className="tr-dashboard-import-formats" style={{ display: "flex", gap: 6, marginBottom: 18, flexWrap: "wrap" }}>
          {Object.values(FORMAT_META).map((f) => (
            <span className="tr-dashboard-import-format-badge" key={f.label} style={{
              fontSize: 11, fontWeight: 600, borderRadius: 20, padding: "3px 11px",
              background: f.bg, color: f.color,
            }}>{f.label}</span>
          ))}
        </div>

        <label className="tr-dashboard-import-file-label" style={{
          display: "flex", flexDirection: "column", alignItems: "center",
          border: `2px dashed ${detected ? C.accent : C.border}`,
          borderRadius: 12, padding: "28px 20px", cursor: "pointer",
          background: detected ? C.accentLt : "#fafbff", marginBottom: 14, gap: 6,
        }}>
          <span className="tr-dashboard-import-file-prompt" style={{ fontSize: 13, color: C.accentText, fontWeight: 600 }}>
            {detected ? t.changeFile : t.chooseFile}
          </span>
          <span className="tr-dashboard-import-file-help" style={{ fontSize: 11, color: C.muted, textAlign: "center" }}>Judge.me · Loox · Yotpo · Stamped · Okendo · Ali Reviews · any CSV with a product + review column</span>
          <input className="tr-dashboard-import-file-input" ref={fileRef} type="file" accept=".csv" style={{ display: "none" }} onChange={handleFile} />
        </label>

        {fmt && (
          <div className="tr-dashboard-import-detected-format" style={{
            display: "flex", alignItems: "center", gap: 10,
            background: fmt.bg, borderRadius: 10, padding: "10px 14px", marginBottom: 14,
          }}>
            <div className="tr-dashboard-import-detected-details">
              <div className="tr-dashboard-import-detected-title" style={{ fontSize: 13, fontWeight: 600, color: fmt.color }}>{fmt.label} format detected</div>
              <div className="tr-dashboard-import-detected-count" style={{ fontSize: 11, color: fmt.color, opacity: 0.8 }}>
                {totalRows} {totalRows !== 1 ? t.reviews : t.review} found
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="tr-dashboard-import-error" style={{
            background: C.redLt, border: `1px solid #fca5a5`,
            borderRadius: 10, padding: "10px 14px",
            fontSize: 12, color: C.red, marginBottom: 14,
          }}>{error}</div>
        )}

        {preview.length > 0 && (
          <div className="tr-dashboard-import-preview" style={{ marginBottom: 18 }}>
            <div className="tr-dashboard-import-preview-title" style={{ fontSize: 10, fontWeight: 600, color: C.muted, letterSpacing: ".07em", textTransform: "uppercase", marginBottom: 8 }}>
              Preview — first {preview.length} of {totalRows} rows
            </div>
            {preview.map((row, i) => (
              <div className="tr-dashboard-import-preview-row" key={i} style={{
                background: "#f9fafb", borderRadius: 10, padding: "10px 14px",
                fontSize: 12, color: C.text, marginBottom: 6,
                border: `1px solid ${C.border}`, display: "flex", flexDirection: "column", gap: 4,
              }}>
                <div className="tr-dashboard-import-preview-customer" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span className="tr-dashboard-import-preview-avatar" style={{
                    width: 26, height: 26, borderRadius: "50%", background: C.accentLt,
                    color: C.accentText, display: "inline-flex", alignItems: "center", justifyContent: "center",
                    fontSize: 11, fontWeight: 600, flexShrink: 0,
                  }}>{(row.customer || "?")[0].toUpperCase()}</span>
                  <strong className="tr-dashboard-import-preview-name" style={{ fontSize: 13 }}>{row.customer}</strong>
                  {row.email && <span className="tr-dashboard-import-preview-email" style={{ color: C.muted, fontSize: 11 }}>{row.email}</span>}
                  <span className="tr-dashboard-import-preview-rating" style={{ marginLeft: "auto", display: "flex" }}>
                    {Array.from({ length: 5 }, (_, idx) => (
                      <span className="tr-dashboard-import-preview-star" key={idx} style={{ color: idx < Number(row.rating) ? "#f59e0b" : "#d1d5db", fontSize: 13 }}>★</span>
                    ))}
                  </span>
                  <span className="tr-dashboard-import-preview-status" style={{
                    fontSize: 10, fontWeight: 600, borderRadius: 20, padding: "2px 8px",
                    background: row.status === "approved" ? C.greenLt : C.amberLt,
                    color: row.status === "approved" ? C.green : C.amber,
                  }}>{row.status}</span>
                </div>
                {row.comment && (
                  <div className="tr-dashboard-import-preview-comment" style={{ color: C.muted, fontSize: 11, paddingLeft: 34, lineHeight: 1.5 }}>
                    {row.comment.length > 100 ? row.comment.slice(0, 100) + "…" : row.comment}
                  </div>
                )}
                {row.mediaUrl && (
                  <div className="tr-dashboard-import-preview-media" style={{ display: "flex", alignItems: "center", gap: 6, paddingLeft: 34 }}>
                    {row.mediaType.startsWith("video/") ? (
                      <video className="tr-dashboard-import-preview-video" src={row.mediaUrl} style={{ width: 36, height: 36, borderRadius: 6, objectFit: "cover" }} />
                    ) : (
                      <img className="tr-dashboard-import-preview-image" src={row.mediaUrl} alt="" style={{ width: 36, height: 36, borderRadius: 6, objectFit: "cover" }} />
                    )}
                    <span className="tr-dashboard-import-preview-media-label" style={{ fontSize: 10.5, color: C.muted }}>
                      {row.mediaType.startsWith("video/") ? "Video attached" : "Image attached"}
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="tr-dashboard-import-actions" style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button className="tr-dashboard-import-cancel-button" onClick={onClose} style={{
            border: "1px solid #8A8A8A", borderRadius: 10, padding: "9px 20px",
            fontSize: 13, fontWeight: 600, background: "#fff", cursor: "pointer", color: C.text,
          }}>{t.cancel}</button>
          <button className="tr-dashboard-import-submit-button" onClick={handleImport} disabled={!preview.length} style={{
            border: "none", borderRadius: 10, padding: "9px 22px",
            fontSize: 13, fontWeight: 600,
            background: preview.length ? C.accent : "#d1d5db",
            color: C.onAccent, cursor: preview.length ? "pointer" : "default",
          }}>
            {preview.length ? `${t.import} ${totalRows} ${totalRows !== 1 ? t.reviews : t.review}` : t.import}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────
   POLARIS PIECES (dashboard design, December 2026)
───────────────────────────────────────── */
const row = { direction: "inline", alignItems: "center" };
const Sub = ({ children }) => <s-text color="subdued">{children}</s-text>;
const Strong = ({ children }) => <s-text type="strong">{children}</s-text>;
const Big = ({ children }) => <span style={{ fontSize: 26, lineHeight: 1.1, fontWeight: 650 }}>{children}</span>;
const Line = ({ columns = "1fr auto", align = "center", children }) => (
  <s-grid gridTemplateColumns={columns} gap="base" alignItems={align}>{children}</s-grid>
);
const flag = (v) => (v ? "" : undefined);

function Stars({ rating }) {
  const filled = Math.round(rating || 0);
  return (
    <s-stack {...row} gap="none" accessibilityLabel={`${filled} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <s-icon key={n} type={n <= filled ? "star-filled" : "star"} tone={n <= filled ? "warning" : "neutral"} />
      ))}
    </s-stack>
  );
}

const STATUS_TONE = { approved: "success", pending: "warning", rejected: "critical" };
const SENTIMENT_TONE = { positive: "success", neutral: "neutral", negative: "critical" };
const PLACEHOLDER_IMAGE = "https://cdn.shopify.com/s/files/1/0533/2089/files/placeholder-images-product-1_large.png";

/* ─────────────────────────────────────────
   REVIEW ROW
───────────────────────────────────────── */
function ReviewRow({ review, onAction, t, selected, onToggleSelect }) {
  const navigate = useNavigate();
  const [replying, setReplying]     = useState(false);
  const [replyDraft, setReplyDraft] = useState(review.reply || "");
  const [editing, setEditing]       = useState(false);
  const [commentDraft, setCommentDraft] = useState(review.comment || "");
  const [addingTag, setAddingTag]   = useState(false);
  const [tagDraft, setTagDraft]     = useState("");
  const [analyzing, setAnalyzing]   = useState(false);
  const [sentiment, setSentiment]   = useState(review.sentiment || null);
  const [pickingProduct, setPickingProduct] = useState(false);
  const menu = `more-${review.id}`;
  const tags = (review.tags || "").split(",").map((s) => s.trim()).filter(Boolean);

  const saveReply = () => {
    onAction("reply", review, { reply: replyDraft });
    setReplying(false);
  };

  const saveComment = () => {
    if (commentDraft !== review.comment) onAction("edit", review, { comment: commentDraft });
    setEditing(false);
  };

  const addTag = (value) => {
    const tag = value.trim();
    if (tag && !tags.includes(tag)) onAction("tag", review, { tags: [...tags, tag].join(",") });
    setTagDraft("");
    setAddingTag(false);
  };

  const removeTag = (tag) => {
    onAction("tag", review, { tags: tags.filter((x) => x !== tag).join(",") || null });
  };

  // The Homepage Reviews widget shows only reviews carrying the "Home" tag.
  const isHomeTagged = tags.includes("Home");
  const addHomeTag = () => onAction("tag", review, { tags: [...tags, "Home"].join(",") });

  const analyzeSentiment = async () => {
    setAnalyzing(true);
    try {
      const res  = await fetch("/api/sentiment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reviewId: review.id }),
      });
      const data = await res.json();
      if (data.success) setSentiment(data.sentiment);
      else notify(data.message || "Could not analyze sentiment.", { isError: true });
    } catch {
      notify("Could not analyze sentiment.", { isError: true });
    } finally {
      setAnalyzing(false);
    }
  };

  const isVideo = review.mediaType?.startsWith("video/");

  return (
    <>
      <s-divider />
      <s-box padding="base" background={selected ? "subdued" : "transparent"}>
        <s-grid gridTemplateColumns="auto 1fr" gap="base">
          <PCheckbox accessibilityLabel={`Select review by ${review.customer}`} checked={selected} onChange={() => onToggleSelect(review.id)} />
          <s-stack gap="small-200">
            <Line columns="auto 1fr auto">
              <s-avatar initials={(review.customer || "?").charAt(0).toUpperCase()} size="small" />
              <s-stack>
                <Strong>{review.customer}</Strong>
                <s-text color="subdued">
                  {review.source === "imported" ? "Imported" : "From your store"}
                  {" · "}
                  <LocalDate value={review.createdAt} locale="en-IN" options={{ day: "2-digit", month: "short", year: "numeric" }} />
                </s-text>
              </s-stack>
              <s-stack {...row} gap="small-200">
                <Stars rating={review.rating} />
                <s-badge tone={STATUS_TONE[review.status]}>{t[review.status] || review.status}</s-badge>
                {review.possibleSpam && <s-badge tone="warning">Possible spam</s-badge>}
              </s-stack>
            </Line>

            {review.status === "rejected" && review.hideReason && (
              <Sub>Hidden: {HIDE_REASONS.find((r) => r.value === review.hideReason)?.label || review.hideReason}</Sub>
            )}

            {review.title && <Strong>{review.title}</Strong>}

            {editing ? (
              <s-stack gap="small-200">
                <PTextArea label="Review text" value={commentDraft} rows={4} onInput={setCommentDraft} />
                <s-stack {...row} gap="small-200">
                  <s-button variant="primary" onClick={saveComment}>Save</s-button>
                  <s-button onClick={() => { setCommentDraft(review.comment || ""); setEditing(false); }}>Cancel</s-button>
                </s-stack>
              </s-stack>
            ) : (
              <s-paragraph>{review.comment}</s-paragraph>
            )}

            {review.mediaUrl && (
              <a href={review.mediaUrl} target="_blank" rel="noreferrer" title={review.fileName || "View attachment"} style={{ alignSelf: "flex-start", display: "inline-block" }}>
                {isVideo ? (
                  <video src={review.mediaUrl} aria-label="Review video" style={{ width: 64, height: 64, borderRadius: 8, objectFit: "cover", display: "block" }} />
                ) : (
                  <s-thumbnail size="base" src={review.mediaUrl} alt="Review photo" />
                )}
              </a>
            )}

            {review.reply && !replying && (
              <s-box background="subdued" borderRadius="base" padding="small-100">
                <Strong>Your reply</Strong>
                <s-paragraph>{review.reply}</s-paragraph>
              </s-box>
            )}

            {replying && (
              <s-box background="subdued" borderRadius="base" padding="small-100">
                <s-stack gap="small-200">
                  <PTextArea label="Public reply" placeholder="Write a public reply to this review…" value={replyDraft} onInput={setReplyDraft} />
                  <s-stack {...row} gap="small-200">
                    <s-button variant="primary" onClick={saveReply}>Save reply</s-button>
                    <s-button onClick={() => setReplying(false)}>Cancel</s-button>
                  </s-stack>
                </s-stack>
              </s-box>
            )}

            <Line>
              <s-stack {...row} gap="small-300">
                {!isHomeTagged && (
                  <s-button variant="tertiary" icon="plus" accessibilityLabel="Show on the Homepage Reviews widget" onClick={addHomeTag}>Home</s-button>
                )}
                {tags.map((tag) => (
                  <PChip key={tag} removable accessibilityLabel={`Remove tag ${tag}`} onRemove={() => removeTag(tag)}>{tag}</PChip>
                ))}
                {addingTag ? (
                  <div style={{ width: 160 }}>
                    <PTextField label="New tag" hideLabel placeholder="Tag, then Enter" value={tagDraft} focusOnMount
                      onInput={setTagDraft} onEnter={addTag} onBlur={() => { if (!tagDraft.trim()) setAddingTag(false); }} />
                  </div>
                ) : (
                  <s-button variant="tertiary" icon="plus" onClick={() => setAddingTag(true)}>Add tag</s-button>
                )}
                {sentiment && SENTIMENT_META[sentiment] && (
                  <s-badge tone={SENTIMENT_TONE[sentiment]}>{SENTIMENT_META[sentiment].label}</s-badge>
                )}
              </s-stack>
              <s-stack {...row} gap="small-300">
                {review.status !== "approved" && <s-button onClick={() => onAction("approve", review)}>{t.approve}</s-button>}
                <s-button onClick={() => setReplying(true)}>Reply</s-button>
                {review.status !== "rejected" && <s-button tone="critical" onClick={() => onAction("reject", review)}>{t.reject}</s-button>}
                <s-button icon="menu-horizontal" commandFor={menu}>More</s-button>
                <s-menu id={menu} accessibilityLabel={`More actions for ${review.customer}`}>
                  <s-button onClick={() => navigate(`/app/reviews/${review.id}`)}>Details, history &amp; AI reply</s-button>
                  <s-button onClick={() => setReplying(true)}>Reply to review</s-button>
                  <s-button onClick={() => { setCommentDraft(review.comment || ""); setEditing(true); }}>Edit review text</s-button>
                  <s-button onClick={() => setPickingProduct(true)}>{review.productId ? "Change" : "Assign"} product</s-button>
                  <s-button disabled={flag(analyzing)} onClick={analyzeSentiment}>
                    {analyzing ? "Analyzing…" : sentiment ? "Re-check sentiment" : "Check sentiment"}
                  </s-button>
                  {review.status !== "rejected" && (
                    <s-section heading="Hide with a reason">
                      {HIDE_REASONS.map((h) => (
                        <s-button key={h.value} onClick={() => onAction("reject", review, { hideReason: h.value })}>{h.label}</s-button>
                      ))}
                    </s-section>
                  )}
                  <s-button tone="critical" onClick={() => onAction("delete", review)}>Delete review</s-button>
                </s-menu>
              </s-stack>
            </Line>

            {pickingProduct && (
              <ProductPicker
                onSelect={(shopifyProductId) => onAction("assignProduct", review, { shopifyProductId })}
                onClose={() => setPickingProduct(false)}
              />
            )}
          </s-stack>
        </s-grid>
      </s-box>
    </>
  );
}

/* ─────────────────────────────────────────
   PRODUCT PICKER — search, used to assign/change a review's product.
───────────────────────────────────────── */
function ProductPicker({ onSelect, onClose }) {
  const fetcher = useFetcher();
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!query.trim()) return;
    const timer = setTimeout(() => {
      fetcher.load(`/app/product-search?q=${encodeURIComponent(query)}`);
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const results = fetcher.data?.products || [];

  const handleSelect = (shopifyProductId) => {
    onSelect(shopifyProductId);
    onClose();
  };

  return (
    <s-box background="subdued" borderRadius="base" padding="small-100" maxInlineSize="380px">
      <s-stack gap="small-200">
        <PSearchField label="Search products" placeholder="Search products by name…" value={query} onInput={setQuery} />
        {fetcher.state === "loading" && <Sub>Searching…</Sub>}
        {results.map((p) => (
          <s-clickable key={p.id} padding="small-200" borderRadius="base" background="base" onClick={() => handleSelect(p.id)}>
            <s-stack {...row} gap="small-200">
              <s-thumbnail size="small-200" src={p.image || PLACEHOLDER_IMAGE} alt="" />
              <s-text>{p.title}</s-text>
            </s-stack>
          </s-clickable>
        ))}
        {query.trim() && fetcher.state !== "loading" && results.length === 0 && <Sub>No products found.</Sub>}
        <s-stack {...row}>
          <s-button variant="tertiary" onClick={onClose}>Cancel</s-button>
        </s-stack>
      </s-stack>
    </s-box>
  );
}

/* ─────────────────────────────────────────
   TOP NUMBERS
───────────────────────────────────────── */
function Numbers({ avgRating, allCount, pendingCount, autoPublish, onAutoPublish, onTab }) {
  return (
    <s-section accessibilityLabel="Review summary">
      <s-grid gridTemplateColumns="repeat(auto-fit, minmax(180px, 1fr))" gap="base">
        <s-stack gap="small-300">
          <Sub>Average rating</Sub>
          <s-stack {...row} gap="small-200"><Big>{avgRating.toFixed(1)}</Big><Stars rating={avgRating} /></s-stack>
        </s-stack>
        <s-clickable borderRadius="base" accessibilityLabel={`Total reviews: ${allCount}. Show all reviews`} onClick={() => onTab("all")}>
          <s-stack gap="small-300"><Sub>Total reviews</Sub><Big>{allCount}</Big></s-stack>
        </s-clickable>
        <s-clickable borderRadius="base" accessibilityLabel={`Waiting for approval: ${pendingCount}. Show pending reviews`} onClick={() => onTab("pending")}>
          <s-stack gap="small-300"><Sub>Waiting for approval</Sub><Big>{pendingCount}</Big></s-stack>
        </s-clickable>
        <PSwitch
          label="Auto-publish"
          details={autoPublish ? "New reviews go live right away." : "New reviews wait for your OK."}
          checked={autoPublish}
          onChange={onAutoPublish}
        />
      </s-grid>
    </s-section>
  );
}

/* ─────────────────────────────────────────
   RATINGS BREAKDOWN — bars fill against the approved total.
───────────────────────────────────────── */
function RatingSummaryCard({ approvedCount, ratingBreakdown, newThisWeek }) {
  const total = approvedCount;
  return (
    <s-section accessibilityLabel="Ratings breakdown">
      <s-stack gap="base">
        <Line>
          <s-heading>Ratings breakdown</s-heading>
          <s-stack {...row} gap="small-200">
            <Sub>Based on {total} approved</Sub>
            {newThisWeek > 0 && <s-badge tone="info">+{newThisWeek} this week</s-badge>}
          </s-stack>
        </Line>
        {[5, 4, 3, 2, 1].map((n) => {
          const count = ratingBreakdown[n] || 0;
          return (
            <Line key={n} columns="52px 1fr 32px">
              <Sub>{n} star</Sub>
              <div aria-hidden="true" style={{ height: 8, borderRadius: 4, background: "#ebebeb", overflow: "hidden" }}>
                <div style={{ height: 8, width: `${total ? Math.min(100, (count / total) * 100) : 0}%`, background: "#303030" }} />
              </div>
              <s-text>{count}</s-text>
            </Line>
          );
        })}
      </s-stack>
    </s-section>
  );
}

/* ─────────────────────────────────────────
   PRODUCT GROUP  (header + its reviews)
───────────────────────────────────────── */
function ProductGroup({ group, onAction, t, selectedIds, onToggleSelect, onToggleGroupSelect }) {
  const [open, setOpen] = useState(true);
  const groupIds     = group.reviews.map((r) => r.id);
  const allSelected  = groupIds.length > 0 && groupIds.every((id) => selectedIds.includes(id));
  const someSelected = groupIds.some((id) => selectedIds.includes(id));
  const count = group.reviews.length;

  return (
    <div className="tr-dashboard-product-group">
      <s-divider />
      <s-box padding="small-200 base" background="subdued">
        <Line columns="auto auto 1fr auto auto">
          <PCheckbox
            accessibilityLabel={`Select all reviews of ${group.productTitle}`}
            checked={allSelected}
            indeterminate={someSelected && !allSelected}
            onChange={() => onToggleGroupSelect(groupIds, allSelected)}
          />
          <s-thumbnail size="small" src={group.productImage || PLACEHOLDER_IMAGE} alt="" />
          <Strong>{group.productTitle}</Strong>
          <s-badge>{count} {count !== 1 ? t.reviews : t.review}</s-badge>
          <s-button
            variant="tertiary"
            icon={open ? "chevron-up" : "chevron-down"}
            accessibilityLabel={`${open ? "Hide" : "Show"} reviews of ${group.productTitle}`}
            onClick={() => setOpen((v) => !v)}
          />
        </Line>
      </s-box>
      {open && group.reviews.map((r) => (
        <ReviewRow
          key={r.id} review={r} onAction={onAction} t={t}
          selected={selectedIds.includes(r.id)} onToggleSelect={onToggleSelect}
        />
      ))}
    </div>
  );
}

/* ─────────────────────────────────────────
   PAGE
───────────────────────────────────────── */
export default function ReviewsPage() {
  const {
    shopLocale, grouped, total, page, limit,
    allCount, approvedCount, pendingCount, rejectedCount,
    ratingBreakdown, avgRating, newThisWeek,
    tab, search, autoPublish, shop, apiKey, showPromos, getStartedDismissed,
    metrics, setupFacts, filters = {}, searchProductIds = [], isPro, aiEnabled, insightReport,
  } = useLoaderData();
  const navigate = useNavigate();
  const reviewsCardRef = useRef(null);

  const submit = useSubmit();
  const actionData = useActionData();
  useActionFeedback(actionData);
  const [searchParams, setSearchParams] = useSearchParams();
  const [showImport, setShowImport] = useState(false);
  const [searchVal,  setSearchVal]  = useState(search);
  const [selectedIds, setSelectedIds] = useState([]);
  const [selectAllPages, setSelectAllPages] = useState(false);
  const [bulkAssigning, setBulkAssigning] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [showInstallDocs, setShowInstallDocs] = useState(false);
  const [guideHidden, setGuideHidden] = useState(false);

  // Deleting/rejecting the last review on a later page leaves that page empty
  // (actions no longer redirect back to page 1) — step back to the first page.
  useEffect(() => {
    if (page > 1 && grouped.length === 0) {
      const next = new URLSearchParams(searchParams);
      next.delete("page");
      setSearchParams(next, { replace: true });
    }
  }, [page, grouped.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // The search box follows the URL (back button, tab links).
  useEffect(() => { setSearchVal(search); }, [search]);

  // Links from Analytics ("What to do next") land on the filtered list.
  useEffect(() => {
    if (window.location.hash === "#reviews-list") reviewsCardRef.current?.scrollIntoView({ block: "start" });
  }, []);

  const lang = shopLocale || "en";
  const t = TRANSLATIONS[lang] || TRANSLATIONS.en;
  const totalPages = Math.ceil(total / limit);

  const handleAction = (actionType, review, extra = {}) => {
    const fd = new FormData();
    fd.append("actionType", actionType);
    fd.append("id", review.id);
    for (const [key, value] of Object.entries(extra)) {
      if (value !== null && value !== undefined) fd.append(key, value);
    }
    submit(fd, { method: "post" });
  };

  const toggleSelect = (id) => {
    setSelectAllPages(false);
    setSelectedIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  };

  const toggleGroupSelect = (groupIds, allSelected) => {
    setSelectAllPages(false);
    if (allSelected) setSelectedIds((prev) => prev.filter((id) => !groupIds.includes(id)));
    else setSelectedIds((prev) => [...new Set([...prev, ...groupIds])]);
  };

  const allVisibleIds = grouped.flatMap((g) => g.reviews.map((r) => r.id));
  const allPageSelected  = allVisibleIds.length > 0 && allVisibleIds.every((id) => selectedIds.includes(id));
  const somePageSelected = allVisibleIds.some((id) => selectedIds.includes(id));
  const toggleSelectAll = () => {
    setSelectAllPages(false);
    setSelectedIds((prev) => prev.length === allVisibleIds.length ? [] : allVisibleIds);
  };
  const handleSelectAllPages = () => { setSelectAllPages(true); setSelectedIds(allVisibleIds); };
  const clearSelection = () => { setSelectedIds([]); setSelectAllPages(false); setBulkAssigning(false); };

  // Publishing or hiding many reviews at once asks first.
  const confirmBulk = async (bulkAction) => {
    const count = selectAllPages ? total : selectedIds.length;
    const plural = count === 1 ? "" : "s";
    const ok = await confirmDialog(
      bulkAction === "approve"
        ? `${count} review${plural} will be published on your store.`
        : `${count} review${plural} will be hidden from your store. You can publish them again later.`,
      { title: bulkAction === "approve" ? `Publish ${count} review${plural}?` : `Hide ${count} review${plural}?`, confirmLabel: bulkAction === "approve" ? "Publish" : "Hide" },
    );
    if (ok) handleBulkAction(bulkAction);
  };

  const handleBulkAction = (bulkAction) => {
    if (selectAllPages) {
      const fd = new FormData();
      fd.append("actionType", "bulkAll");
      fd.append("bulkAction", bulkAction);
      fd.append("filterTab", tab);
      fd.append("filterSearch", search);
      fd.append("filters", JSON.stringify(filters));
      fd.append("productIds", searchProductIds.join(","));
      submit(fd, { method: "post" });
      clearSelection();
      return;
    }
    if (!selectedIds.length) return;
    const fd = new FormData();
    fd.append("actionType", "bulk");
    fd.append("bulkAction", bulkAction);
    fd.append("ids", JSON.stringify(selectedIds));
    submit(fd, { method: "post" });
    clearSelection();
  };

  const confirmBulkDelete = async () => {
    const count = selectAllPages ? total : selectedIds.length;
    if (await confirmDialog("This cannot be undone.", { title: `Delete ${count} review${count !== 1 ? "s" : ""}?`, confirmLabel: "Delete", destructive: true })) {
      handleBulkAction("delete");
    }
  };

  const handleBulkAssignProduct = (shopifyProductId) => {
    if (!selectedIds.length) return;
    const fd = new FormData();
    fd.append("actionType", "bulkAssignProduct");
    fd.append("shopifyProductId", shopifyProductId);
    fd.append("ids", JSON.stringify(selectedIds));
    submit(fd, { method: "post" });
    clearSelection();
  };

  const handleToggleAutoPublish = () => {
    const fd = new FormData();
    fd.append("actionType", "toggleAutoPublish");
    fd.append("autoPublish", String(!autoPublish));
    submit(fd, { method: "post" });
  };

  const dismissGuide = () => {
    setGuideHidden(true);
    const fd = new FormData();
    fd.append("actionType", "dismissGetStarted");
    submit(fd, { method: "post" });
  };

  const handleImport = (rows) => {
    const fd = new FormData();
    fd.append("actionType", "import");
    fd.append("rows", JSON.stringify(rows));
    submit(fd, { method: "post" });
  };

  const handleInstallScript = () => setShowInstallDocs(true);

  const exportCSV = () => {
    const toCSVCell = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const rows = grouped.flatMap((g) =>
      g.reviews.map((r) =>
        [r.customer, r.email || "", g.productTitle, g.productId,
         r.rating, r.comment, r.status, r.createdAt].map(toCSVCell).join(",")
      )
    );
    const csv = [
      ["Customer","Email","Product","ProductId","Rating","Comment","Status","Date"].map(toCSVCell).join(","),
      ...rows,
    ].join("\n");
    Object.assign(document.createElement("a"), {
      href: URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })),
      download: "reviews.csv",
    }).click();
    notify("Export downloaded");
  };

  const exportServer = async (scope, filename) => {
    const params = new URLSearchParams({ scope });
    if (scope === "selected") {
      params.set("ids", selectedIds.join(","));
    } else {
      params.set("tab", tab);
      params.set("search", search);
      for (const [k, v] of Object.entries(filters)) params.set(k, v);
      if (searchProductIds.length) params.set("productIds", searchProductIds.join(","));
    }
    setExporting(true);
    try {
      const res = await fetch(`/app/export-reviews?${params.toString()}`);
      if (!res.ok) throw new Error("export failed");
      const blob = await res.blob();
      Object.assign(document.createElement("a"), {
        href: URL.createObjectURL(blob),
        download: filename,
      }).click();
      notify("Export downloaded");
    } catch {
      notify("Export failed. Please try again.", { isError: true });
    } finally {
      setExporting(false);
    }
  };

  const handleExportSelected = () =>
    selectAllPages ? exportServer("all", "reviews-all.csv") : exportServer("selected", "reviews-selected.csv");

  // Filters and the overview date range stay in the URL when the tab,
  // search or page changes.
  const go = (params) => {
    const next = new URLSearchParams();
    for (const k of [...FILTER_KEYS, "range"]) {
      const v = searchParams.get(k);
      if (v) next.set(k, v);
    }
    for (const [k, v] of Object.entries(params)) {
      if (v !== "" && v != null) next.set(k, String(v));
    }
    setSearchParams(next, { preventScrollReset: true });
  };
  const setFilter = (key, value) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value); else next.delete(key);
    next.delete("page");
    clearSelection();
    setSearchParams(next, { preventScrollReset: true });
  };
  const clearFilters = () => {
    const next = new URLSearchParams(searchParams);
    FILTER_KEYS.forEach((k) => next.delete(k));
    next.delete("page");
    clearSelection();
    setSearchParams(next, { preventScrollReset: true });
  };
  const changeTab  = (tk) => go({ tab: tk, search: searchVal, page: 1 });
  const changePage = (p)  => go({ tab, search: searchVal, page: p });
  const runSearch = (value) => go({ tab, search: value, page: 1 });

  // Search runs a moment after typing stops (Enter runs it at once).
  useEffect(() => {
    if (searchVal === search) return undefined;
    const timer = setTimeout(() => runSearch(searchVal), 500);
    return () => clearTimeout(timer);
  }, [searchVal]); // eslint-disable-line react-hooks/exhaustive-deps

  const TABS = [
    { key: "all",      label: t.allReviews, count: allCount      },
    { key: "approved", label: t.approved,   count: approvedCount },
    { key: "pending",  label: t.pending,    count: pendingCount  },
    { key: "rejected", label: t.rejected,   count: rejectedCount },
  ];

  const isFirstTime = allCount === 0;
  const selectedCount = selectAllPages ? total : selectedIds.length;
  const selectionLabel = selectAllPages
    ? `All ${total} reviews selected`
    : allPageSelected
      ? `All ${allVisibleIds.length} on this page selected`
      : somePageSelected
        ? `${selectedIds.length} of ${allVisibleIds.length} selected`
        : `Select all (${allVisibleIds.length})`;

  return (
    <s-page heading={t.pageTitle}>
      <s-menu id="export-menu" accessibilityLabel={t.exportCSV}>
        <s-button onClick={exportCSV}>Export this page ({allVisibleIds.length})</s-button>
        <s-button disabled={flag(!selectedIds.length)} onClick={() => { if (selectedIds.length) handleExportSelected(); }}>
          Export selected ({selectedCount})
        </s-button>
        <s-button onClick={() => exportServer("all", "reviews-all.csv")}>Export all reviews ({total})</s-button>
      </s-menu>

      {showImport && <ImportModal onClose={() => setShowImport(false)} onImport={handleImport} t={t} />}
      {showInstallDocs && <InstallWidgetModal shop={shop} apiKey={apiKey} onClose={() => setShowInstallDocs(false)} />}

      <s-stack gap="base">
        <s-stack direction="inline" justifyContent="end" alignItems="center" gap="small-200">
          <s-button onClick={() => navigate("/app/review-groups")}>
            {isPro ? "Review groups" : "Review groups (Advanced)"}
          </s-button>
          <s-button onClick={() => setShowImport(true)}>{t.import}</s-button>
          <s-button commandFor="export-menu" icon="chevron-down" disabled={flag(exporting)}>
            {exporting ? "Exporting…" : t.exportCSV}
          </s-button>
          <s-button variant="primary" onClick={handleInstallScript}>{t.installWidget}</s-button>
        </s-stack>
        <Numbers
          avgRating={avgRating}
          allCount={allCount}
          pendingCount={pendingCount}
          autoPublish={autoPublish}
          onAutoPublish={handleToggleAutoPublish}
          onTab={changeTab}
        />

        {/* Setup guide (until every step is done or it is dismissed) */}
        {!getStartedDismissed && !guideHidden && (
          <SetupGuide
            facts={setupFacts}
            shop={shop}
            apiKey={apiKey}
            onImport={() => setShowImport(true)}
            onOpenWidgets={() => navigate("/app/widgets")}
            onGoToReviews={() => reviewsCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
            onDismiss={dismissGuide}
          />
        )}

        {/* Quick setup: stars, reviews and card ratings through the app embed */}
        <QuickSetupCard />

        {/* Store setup: app embed + widget blocks (Built for Shopify 4.2.3) */}
        <ThemeStatusCard />

        <DashboardOverview
          metrics={metrics}
          onRangeChange={(range) => {
            const next = new URLSearchParams(searchParams);
            if (range === 30) next.delete("range"); else next.set("range", String(range));
            setSearchParams(next, { replace: true, preventScrollReset: true });
          }}
          onOpenAnalytics={() => navigate(`/app/analytics${metrics.range !== 30 ? `?range=${metrics.range}` : ""}`)}
          analyticsLocked={!isPro}
        />

        <s-grid gridTemplateColumns="repeat(auto-fit, minmax(340px, 1fr))" gap="base">
          <RatingSummaryCard approvedCount={approvedCount} ratingBreakdown={ratingBreakdown} newThisWeek={newThisWeek} />
          {!isFirstTime && <ImprovementReport report={insightReport} isPro={isPro} aiEnabled={aiEnabled} />}
        </s-grid>

        {/* Reviews: tabs, search, filters, bulk actions, list */}
        <div ref={reviewsCardRef} id="reviews-list" style={{ scrollMarginTop: 16 }}>
          <s-section padding="none" accessibilityLabel="Reviews">
            <s-box padding="base">
              <div className="tr-rev-head">
                <div className="tr-rev-tabs"><s-stack {...row} gap="small-300">
                  {TABS.map(({ key, label, count }) => (
                    <s-button key={key} variant={tab === key ? "secondary" : "tertiary"} onClick={() => changeTab(key)}>
                      {label} ({count})
                    </s-button>
                  ))}
                </s-stack></div>
                <div className="tr-rev-search"><PSearchField
                  label={t.search}
                  placeholder={t.searchPlaceholder}
                  value={searchVal}
                  onInput={setSearchVal}
                  onEnter={(v) => { setSearchVal(v); runSearch(v); }}
                /></div>
                <style>{`.tr-rev-head{display:flex;flex-wrap:wrap;gap:12px;align-items:center}.tr-rev-tabs{flex:1 1 auto;min-width:0}.tr-rev-search{flex:0 1 300px;min-width:200px}@media (max-width:600px){.tr-rev-search{flex:1 1 100%}}`}</style>
              </div>
            </s-box>

            {!isFirstTime && <ReviewFiltersBar filters={filters} total={total} onChange={setFilter} onClear={clearFilters} />}

            {grouped.length > 0 && (
              <>
                <s-divider />
                <s-box padding="small-200 base" background={selectedIds.length ? "subdued" : "transparent"}>
                  <s-stack gap="small-200">
                    <s-stack {...row} gap="small-200">
                      <PCheckbox
                        label={selectionLabel}
                        checked={allPageSelected || selectAllPages}
                        indeterminate={somePageSelected && !allPageSelected && !selectAllPages}
                        onChange={toggleSelectAll}
                      />
                      {selectedIds.length > 0 && (
                        <>
                          <s-button onClick={() => confirmBulk("approve")}>{t.approve}</s-button>
                          <s-button onClick={() => confirmBulk("reject")}>{t.reject}</s-button>
                          <s-button icon="plus" onClick={() => handleBulkAction("homeAdd")}>Add Home tag</s-button>
                          <s-button onClick={() => handleBulkAction("homeRemove")}>Remove Home tag</s-button>
                          {!selectAllPages && <s-button onClick={() => setBulkAssigning((v) => !v)}>Assign product</s-button>}
                          <s-button tone="critical" onClick={confirmBulkDelete}>Delete</s-button>
                          <s-button variant="tertiary" onClick={clearSelection}>Clear</s-button>
                        </>
                      )}
                    </s-stack>
                    {allPageSelected && !selectAllPages && total > allVisibleIds.length && (
                      <s-stack {...row} gap="small-200">
                        <Sub>All {allVisibleIds.length} reviews on this page are selected.</Sub>
                        <s-button variant="tertiary" onClick={handleSelectAllPages}>Select all {total} reviews</s-button>
                      </s-stack>
                    )}
                    {selectAllPages && (
                      <s-stack {...row} gap="small-200">
                        <Sub>All {total} reviews are selected.</Sub>
                        <s-button variant="tertiary" onClick={clearSelection}>Clear selection</s-button>
                      </s-stack>
                    )}
                    {bulkAssigning && selectedIds.length > 0 && !selectAllPages && (
                      <ProductPicker onSelect={handleBulkAssignProduct} onClose={() => setBulkAssigning(false)} />
                    )}
                  </s-stack>
                </s-box>
              </>
            )}

            {grouped.length === 0 ? (
              <>
                <s-divider />
                {isFirstTime ? (
                  <s-box padding="large">
                    <s-stack gap="base" alignItems="center">
                      <s-icon type="star" />
                      <s-heading>No reviews yet</s-heading>
                      <s-paragraph>Once customers leave a review, it shows up here. You can also import the ones you already have.</s-paragraph>
                      <s-stack {...row} gap="small-200">
                        <s-button variant="primary" onClick={handleInstallScript}>{t.installWidget}</s-button>
                        <s-button onClick={() => setShowImport(true)}>{t.import}</s-button>
                      </s-stack>
                    </s-stack>
                  </s-box>
                ) : (
                  <s-box padding="large"><Sub>{t.noReviews}</Sub></s-box>
                )}
              </>
            ) : (
              grouped.map((g) => (
                <ProductGroup
                  key={g.productId} group={g} onAction={handleAction} t={t}
                  selectedIds={selectedIds} onToggleSelect={toggleSelect}
                  onToggleGroupSelect={toggleGroupSelect}
                />
              ))
            )}

            {totalPages > 1 && (
              <>
                <s-divider />
                <s-box padding="base">
                  <s-stack {...row} justifyContent="center" gap="base">
                    <s-button disabled={flag(page === 1)} onClick={() => changePage(page - 1)}>{t.prev}</s-button>
                    <Sub>{t.page} {page} {t.of} {totalPages}</Sub>
                    <s-button disabled={flag(page === totalPages)} onClick={() => changePage(page + 1)}>{t.next}</s-button>
                  </s-stack>
                </s-box>
              </>
            )}
          </s-section>
        </div>

        <s-stack {...row} justifyContent="center" gap="small-300">
          <Sub>Need help setting up?</Sub>
          <s-link href="/how-to-install-widgets" target="_blank">How to install widgets</s-link>
        </s-stack>

        {/* Our other apps */}
        {showPromos && <RecommendedApps />}
      </s-stack>
    </s-page>
  );
}
