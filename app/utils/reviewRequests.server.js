// Review request emails (Review requests page, Advanced plan).
//
// The app does not send email itself. Once a day it reads the shop's
// fulfilled orders (optional read_orders scope) and, when an order's delay has
// passed, sends a "Review Request" event to the shop's connected Klaviyo
// and/or Shopify Flow. The merchant's Klaviyo flow / Shopify workflow sends
// the actual email, so their own sender, design and unsubscribe rules apply.
//
// Rules:
//  - Only orders fulfilled after the merchant turned requests on are asked.
//  - One request per order, never repeated.
//  - Products the customer already reviewed (same email) are left out; if
//    nothing is left the request is skipped.
//  - A request more than 14 days late (e.g. the feature was paused) is skipped.
import prisma from "../db.server";
import { unauthenticated } from "../shopify.server";
import { sendKlaviyoEvent } from "./klaviyo.server";
import { fireFlowTrigger } from "./flow.server";
import { buildReviewLink } from "./reviewQr.server";
import { orderToken, withOrderToken } from "./verifiedReview.server";
import { DELAY_CHOICES, METRIC_NAME } from "./reviewRequests";

export { DELAY_CHOICES, METRIC_NAME };

export const REQUEST_TOOLS = ["klaviyo", "shopify_flow"];
export const FLOW_HANDLE = "review-request-due";
const DAY = 24 * 60 * 60 * 1000;
const LATE_LIMIT = 14 * DAY;
const MAX_PRODUCTS = 5;
const ORDER_PAGES = 10; // 50 orders a page
const MAX_SENDS = 100; // per shop per run

export class ReviewRequestError extends Error {}

const numericId = (gid) => String(gid || "").split("/").pop();

export function cleanDelay(value) {
  const n = Number(value);
  return DELAY_CHOICES.includes(n) ? n : 7;
}

// The text the email can show about the review coupon (Review Coupon page).
// The code itself is never sent: the customer sees it after reviewing.
export function rewardMessage(coupon) {
  if (!coupon?.enabled || !coupon.code) return "";
  return coupon.mediaOnly
    ? "Add a photo or video to your review and get a discount code for your next order. Every honest review counts, good or bad."
    : "Leave a review and get a discount code for your next order. Every honest review counts, good or bad.";
}

// The earliest successful fulfillment of an order, or null.
export function fulfilledAtOf(order) {
  const times = (order?.fulfillments || [])
    .filter((f) => f?.status === "SUCCESS" && f.createdAt)
    .map((f) => new Date(f.createdAt).getTime())
    .filter(Number.isFinite);
  return times.length ? new Date(Math.min(...times)) : null;
}

// Unique products of an order with a review link each (max 5).
export function orderProducts(order, domainUrl) {
  const seen = new Set();
  const out = [];
  for (const line of order?.lineItems?.nodes || []) {
    const p = line?.product;
    if (!p?.id || seen.has(p.id) || !p.onlineStoreUrl) continue;
    seen.add(p.id);
    let url;
    try { url = buildReviewLink(domainUrl, p.handle); } catch { continue; }
    out.push({
      productId: numericId(p.id),
      title: String(p.title || "").slice(0, 255),
      url,
      image: p.featuredMedia?.preview?.image?.url || "",
    });
    if (out.length >= MAX_PRODUCTS) break;
  }
  return out;
}

const SCOPES_QUERY = `#graphql
  query { currentAppInstallation { accessScopes { handle } } }`;

export async function hasOrderAccess(admin) {
  try {
    const res = await admin.graphql(SCOPES_QUERY);
    const handles = ((await res.json())?.data?.currentAppInstallation?.accessScopes || []).map((s) => s.handle);
    return handles.includes("read_orders") || handles.includes("write_orders");
  } catch {
    return false;
  }
}

const ORDERS_QUERY = `#graphql
  query ReviewRequestOrders($q: String!, $after: String) {
    shop { primaryDomain { url } }
    orders(first: 50, after: $after, sortKey: UPDATED_AT, query: $q) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id name email updatedAt cancelledAt
        customer { firstName }
        fulfillments(first: 10) { createdAt status }
        lineItems(first: 20) {
          nodes { product { id title handle onlineStoreUrl featuredMedia { preview { image { url } } } } }
        }
      }
    }
  }`;

function accessMessage(errors) {
  const text = errors.map((e) => e?.message || "").join(" ");
  if (/approved|protected customer|access denied|ACCESS_DENIED/i.test(text)) {
    return "Shopify hasn't given this app access to customer emails yet, so review requests can't be sent.";
  }
  return "Shopify didn't return your orders. We'll try again tomorrow.";
}

// Reads orders updated since the last run and queues a request for each newly
// fulfilled one. Returns { queued, domain }.
export async function queueFulfilledOrders(shop, admin, setting) {
  const since = setting.checkedUntil || setting.startedAt;
  const startedAt = setting.startedAt ? new Date(setting.startedAt) : new Date();
  const q = `updated_at:>='${new Date(since || Date.now()).toISOString()}'`;
  let after = null;
  let queued = 0;
  let domain = null;
  let lastUpdated = null;
  let finished = false;

  for (let page = 0; page < ORDER_PAGES; page++) {
    const res = await admin.graphql(ORDERS_QUERY, { variables: { q, after } });
    const json = await res.json();
    const conn = json?.data?.orders;
    if (!conn) throw new ReviewRequestError(accessMessage(json?.errors || []));
    domain = json.data.shop?.primaryDomain?.url || domain;

    for (const order of conn.nodes || []) {
      if (order.updatedAt) lastUpdated = order.updatedAt;
      if (order.cancelledAt) continue;
      const email = String(order.email || "").trim().toLowerCase();
      const fulfilledAt = fulfilledAtOf(order);
      if (!email || !fulfilledAt || fulfilledAt < startedAt) continue;
      const products = orderProducts(order, domain);
      if (!products.length) continue;
      const existing = await prisma.reviewRequest.findUnique({ where: { shop_orderId: { shop, orderId: order.id } } });
      if (existing) continue;
      await prisma.reviewRequest.create({
        data: {
          shop,
          orderId: order.id,
          orderName: String(order.name || "").slice(0, 64),
          email,
          customer: String(order.customer?.firstName || "").slice(0, 100),
          products,
          fulfilledAt,
          sendAfter: new Date(fulfilledAt.getTime() + cleanDelay(setting.delayDays) * DAY),
        },
      });
      queued++;
    }
    if (!conn.pageInfo?.hasNextPage) { finished = true; break; }
    after = conn.pageInfo.endCursor;
  }

  // Next run starts where this one stopped (all read: now).
  const checkedUntil = finished ? new Date() : (lastUpdated ? new Date(lastUpdated) : since);
  await prisma.reviewRequestSetting.update({ where: { shop }, data: { checkedUntil } });
  return { queued, domain };
}

// Event for Klaviyo (properties) and the Shopify Flow trigger (payload).
export function requestEvent(row, { askForMedia, reward }) {
  // Each link carries a signed order token, so a review written from it is
  // saved as a verified purchase (utils/verifiedReview.server.js).
  const token = orderToken(row.shop, row.orderId);
  const products = (row.products || []).map((p) => (token ? { ...p, url: withOrderToken(p.url, token) } : p));
  const properties = {
    order_name: row.orderName,
    customer_name: row.customer || "",
    review_url: products[0]?.url || "",
    products,
    product_names: products.map((p) => p.title).join(", "),
    ask_for_photos: Boolean(askForMedia),
    reward_message: reward || "",
  };
  const flowPayload = {
    "customer email": row.email,
    "customer name": properties.customer_name,
    "order name": properties.order_name,
    "product names": properties.product_names,
    "review link": properties.review_url,
    "ask for photos": askForMedia ? "yes" : "no",
    "reward message": properties.reward_message,
  };
  return { properties, flowPayload };
}

// Sends one event to every connected tool. Throws only when all fail.
async function deliver(shop, tools, row, event) {
  const errors = [];
  for (const tool of tools) {
    try {
      if (tool.provider === "klaviyo") {
        await sendKlaviyoEvent(tool.apiKey, {
          metricName: METRIC_NAME, email: row.email, properties: event.properties, uniqueId: `review-request-${row.orderId}`,
        });
      } else if (tool.provider === "shopify_flow") {
        await fireFlowTrigger(shop, { handle: FLOW_HANDLE, payload: event.flowPayload });
      }
    } catch (error) {
      errors.push(`${tool.provider === "klaviyo" ? "Klaviyo" : "Shopify Flow"}: ${String(error?.message || error).slice(0, 200)}`);
    }
  }
  if (errors.length === tools.length) throw new ReviewRequestError(errors.join("; "));
  return errors;
}

export async function connectedTools(shop) {
  return prisma.integration.findMany({ where: { shop, connected: true, provider: { in: REQUEST_TOOLS } } });
}

// Sends the requests whose delay has passed. Returns { sent, skipped, failed }.
export async function sendDueRequests(shop, setting, { now = new Date() } = {}) {
  const rows = await prisma.reviewRequest.findMany({
    where: { shop, status: "pending", sendAfter: { lte: now } },
    orderBy: { sendAfter: "asc" },
    take: MAX_SENDS,
  });
  const result = { sent: 0, skipped: 0, failed: 0 };
  if (!rows.length) return result;

  const [tools, coupon, store] = await Promise.all([
    connectedTools(shop),
    prisma.reviewCoupon.findUnique({ where: { shop } }),
    prisma.store.findUnique({ where: { shop }, select: { id: true } }),
  ]);
  const reward = rewardMessage(coupon);

  const finish = async (row, status, note = null) => {
    await prisma.reviewRequest.update({ where: { id: row.id }, data: { status, note, sentAt: status === "sent" ? now : null } });
    result[status === "sent" ? "sent" : status === "failed" ? "failed" : "skipped"]++;
  };

  for (const row of rows) {
    // Claim the row so two runs at once never send it twice.
    const claim = await prisma.reviewRequest.updateMany({ where: { id: row.id, status: "pending" }, data: { status: "sending" } });
    if (!claim.count) continue;

    if (now.getTime() - new Date(row.sendAfter).getTime() > LATE_LIMIT) { await finish(row, "skipped", "Too late to ask"); continue; }
    if (!tools.length) { await finish(row, "skipped", "No email tool connected"); continue; }

    // Leave out products this customer already reviewed.
    let products = row.products || [];
    if (store) {
      const known = await prisma.product.findMany({
        where: { storeId: store.id, shopifyProductId: { in: products.map((p) => p.productId) } },
        select: { id: true, shopifyProductId: true },
      });
      if (known.length) {
        const reviewed = await prisma.review.findMany({
          where: { storeId: store.id, email: row.email, productId: { in: known.map((k) => k.id) } },
          select: { productId: true },
        });
        const reviewedShopifyIds = new Set(
          reviewed.map((r) => known.find((k) => k.id === r.productId)?.shopifyProductId).filter(Boolean).map(String),
        );
        products = products.filter((p) => !reviewedShopifyIds.has(String(p.productId)));
      }
    }
    if (!products.length) { await finish(row, "skipped", "Already reviewed"); continue; }

    try {
      const partial = await deliver(shop, tools, row, requestEvent({ ...row, products }, { askForMedia: setting.askForMedia, reward }));
      await finish(row, "sent", partial.length ? partial.join("; ") : null);
    } catch (error) {
      await finish(row, "failed", String(error?.message || error).slice(0, 500));
    }
  }
  return result;
}

export async function getRequestSetting(shop) {
  return prisma.reviewRequestSetting.findUnique({ where: { shop } });
}

export async function saveRequestSetting(shop, { enabled, delayDays, askForMedia }) {
  const current = await getRequestSetting(shop);
  const now = new Date();
  const turningOn = enabled && !current?.enabled;
  const data = {
    enabled: Boolean(enabled),
    delayDays: cleanDelay(delayDays),
    askForMedia: Boolean(askForMedia),
    // Turning on (again) starts fresh: orders fulfilled while it was off are not asked.
    ...(turningOn ? { startedAt: now, checkedUntil: now, lastError: null } : {}),
  };
  return prisma.reviewRequestSetting.upsert({ where: { shop }, update: data, create: { shop, ...data } });
}

// One shop's daily run. Returns a short summary (also stored as lastError).
export async function runForShop(shop, admin, setting, { now = new Date() } = {}) {
  try {
    if (!(await hasOrderAccess(admin))) throw new ReviewRequestError("Order access isn't allowed yet. Click Allow order access on the Review requests page.");
    const { queued } = await queueFulfilledOrders(shop, admin, setting);
    const sent = await sendDueRequests(shop, setting, { now });
    await prisma.reviewRequestSetting.update({ where: { shop }, data: { lastRunAt: now, lastError: null } });
    return { queued, ...sent };
  } catch (error) {
    const message = error instanceof ReviewRequestError ? error.message : "Checking orders didn't work. We'll try again tomorrow.";
    if (!(error instanceof ReviewRequestError)) console.error(`[review-requests] ${shop}:`, error?.message || error);
    await prisma.reviewRequestSetting.update({ where: { shop }, data: { lastRunAt: now, lastError: message } }).catch(() => {});
    return { error: message };
  }
}

// Cron: every shop with requests turned on.
export async function runAllReviewRequests({ hasAccess, now = new Date() } = {}) {
  let settings;
  try {
    settings = await prisma.reviewRequestSetting.findMany({ where: { enabled: true } });
  } catch {
    return { shops: 0, failed: 0 }; // table not created yet
  }
  let failed = 0;
  for (const setting of settings) {
    if (hasAccess && !(await hasAccess(setting.shop))) continue;
    try {
      const { admin } = await unauthenticated.admin(setting.shop);
      const r = await runForShop(setting.shop, admin, setting, { now });
      if (r.error) failed++;
    } catch (error) {
      failed++;
      console.error(`[review-requests] ${setting.shop}: no session`, error?.message || error);
    }
  }
  return { shops: settings.length, failed };
}

// "Send a test" button: one sample event to the shop's own email address, so
// the "Review Request" metric / trigger shows up in Klaviyo or Flow.
export async function sendTestRequest(shop, admin, setting) {
  const tools = await connectedTools(shop);
  if (!tools.length) throw new ReviewRequestError("Connect Klaviyo or Shopify Flow on the Integrations page first.");
  let data;
  try {
    const res = await admin.graphql(`#graphql
      query { shop { email primaryDomain { url } }
        products(first: 25, query: "status:active published_status:published") { nodes { id title handle onlineStoreUrl featuredMedia { preview { image { url } } } } } }`);
    data = (await res.json())?.data;
  } catch {
    data = null;
  }
  if (!data?.shop?.email) throw new ReviewRequestError("Shopify didn't respond. Please try again.");
  // The first product that is live on the Online Store (has a storefront URL).
  const products = orderProducts({ lineItems: { nodes: (data.products?.nodes || []).map((product) => ({ product })) } }, data.shop.primaryDomain?.url).slice(0, 1);
  if (!products.length) throw new ReviewRequestError("No product is live on your Online Store yet. Publish one product to the Online Store sales channel, then send the test again (it needs a review link).");
  const coupon = await prisma.reviewCoupon.findUnique({ where: { shop } });
  const row = { orderId: "test", orderName: "#TEST", email: String(data.shop.email).toLowerCase(), customer: "Test", products };
  const partial = await deliver(shop, tools, row, requestEvent(row, { askForMedia: setting?.askForMedia ?? true, reward: rewardMessage(coupon) }));
  return { email: row.email, warnings: partial };
}

export async function recentRequests(shop) {
  try {
    const [rows, counts] = await Promise.all([
      prisma.reviewRequest.findMany({ where: { shop }, orderBy: { createdAt: "desc" }, take: 25 }),
      prisma.reviewRequest.groupBy({ by: ["status"], where: { shop }, _count: { status: true } }),
    ]);
    const byStatus = Object.fromEntries(counts.map((c) => [c.status, c._count.status]));
    return {
      available: true,
      counts: { pending: byStatus.pending || 0, sent: byStatus.sent || 0, skipped: byStatus.skipped || 0, failed: byStatus.failed || 0 },
      rows: rows.map((r) => ({
        id: r.id, orderName: r.orderName, customer: r.customer, status: r.status === "sending" ? "pending" : r.status,
        note: r.note, sendAfter: r.sendAfter, sentAt: r.sentAt,
        products: (r.products || []).map((p) => p.title),
      })),
    };
  } catch {
    return { available: false, counts: { pending: 0, sent: 0, skipped: 0, failed: 0 }, rows: [] };
  }
}
