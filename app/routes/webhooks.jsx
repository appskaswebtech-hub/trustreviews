import crypto from "crypto";
import { queueRatingSync } from "../utils/productRatings.server";
import prisma from "../db.server";
import { deleteUploadedFiles } from "../utils/uploads.server";

// A file is kept while any remaining review still points at it.
const fileStillUsed = async (name) =>
  (await prisma.review.count({ where: { mediaUrl: { endsWith: `/uploads/${name}` } } })) > 0;

// Media URLs of the reviews matching `where`, read before they are deleted.
const reviewMedia = async (where) =>
  (await prisma.review.findMany({ where: { ...where, mediaUrl: { not: null } }, select: { mediaUrl: true } }))
    .map((r) => r.mediaUrl);

// Every table keyed by the shop domain. Store-linked tables (products,
// reviews, questions, AI summaries, translations, votes) are removed by the
// Store delete through onDelete: Cascade.
const SHOP_KEYED_MODELS = [
  "widgetInstall", "widgetBlockAssignment", "reviewFormSettings", "reviewListSettings",
  "reviewCoupon", "shopPlan", "widgetSettings", "storeApiKey", "integration",
  "googleReviewsWidget", "googleBusinessConnection", "socialConnection", "socialOAuthState",
  "socialVideo", "googleOAuthState", "googleFullReview", "googleSyncLog", "storeCustomCode",
  "widgetTemplate", "widget", "aiInsightReport", "aiTopicReport", "widgetStat",
  "widgetSpeed", "widgetAbTest", "storeLinkCode", "reviewRequestSetting", "reviewRequest",
  "session",
];

// customers/redact: erase what the app holds about one customer in one shop —
// the reviews and questions they submitted (matched by email), the photos and
// videos they uploaded with those reviews, and their helpful/not-helpful
// votes (stored as "c:<customer id>").
async function redactCustomer(shop, data) {
  const store = await prisma.store.findUnique({ where: { shop } });
  if (!store) return;
  const email = data?.customer?.email?.trim();
  const customerId = data?.customer?.id;
  if (email) {
    // Review requests (Review requests page) hold the customer's email.
    await prisma.reviewRequest.deleteMany({ where: { shop, email: email.toLowerCase() } }).catch(() => {});
    const media = await reviewMedia({ storeId: store.id, email });
    const reviews = await prisma.review.deleteMany({ where: { storeId: store.id, email } });
    if (reviews.count) queueRatingSync(shop, null);
    const questions = await prisma.question.deleteMany({ where: { storeId: store.id, email } });
    const files = await deleteUploadedFiles(media, fileStillUsed);
    console.log(`[customers/redact] ${shop}: deleted ${reviews.count} reviews, ${questions.count} questions, ${files} files`);
  }
  if (customerId) {
    await prisma.reviewVote.deleteMany({
      where: { voterId: `c:${customerId}`, review: { storeId: store.id } },
    });
  }
}

// shop/redact (sent 48 hours after uninstall): delete everything for the shop,
// including the review photos/videos in public/uploads.
async function redactShop(shop) {
  const store = await prisma.store.findUnique({ where: { shop }, select: { id: true } });
  const media = store ? await reviewMedia({ storeId: store.id }) : [];
  for (const model of SHOP_KEYED_MODELS) {
    try {
      await prisma[model].deleteMany({ where: { shop } });
    } catch (err) {
      console.error(`[shop/redact] ${shop}: ${model} delete failed:`, err?.message || err);
    }
  }
  // Store sync links where this shop is either side, and their copy records.
  // Copies already made in the other store stay there (they carry no email).
  try {
    for (const side of ["sourceShop", "targetShop"]) {
      const links = await prisma.storeLink.findMany({ where: { [side]: shop }, select: { id: true } });
      const ids = links.map((l) => l.id);
      if (!ids.length) continue;
      await prisma.syncedReview.deleteMany({ where: { linkId: { in: ids } } });
      await prisma.storeLink.deleteMany({ where: { id: { in: ids } } });
    }
  } catch (err) {
    console.error(`[shop/redact] ${shop}: store links delete failed:`, err?.message || err);
  }
  await prisma.store.deleteMany({ where: { shop } });
  const files = await deleteUploadedFiles(media, fileStillUsed);
  console.log(`[shop/redact] ${shop}: all shop data deleted, ${files} files`);
}

export const action = async ({ request }) => {
  const rawBody = await request.text(); // MUST be raw

  const hmac = request.headers.get("x-shopify-hmac-sha256") || "";

  const hash = crypto
    .createHmac("sha256", process.env.SHOPIFY_API_SECRET)
    .update(rawBody, "utf8")
    .digest("base64");

  // Constant-time compare; a missing or wrong HMAC gets 401.
  const a = Buffer.from(hash);
  const b = Buffer.from(hmac);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const topic = request.headers.get("x-shopify-topic");
  const data = JSON.parse(rawBody);
  const shop = request.headers.get("x-shopify-shop-domain") || data?.shop_domain;

  console.log("Webhook received:", topic, shop);

  try {
    switch (topic) {
      case "app/uninstalled":
        console.log("App uninstalled");
        break;

      case "customers/data_request":
        // The app stores only the reviews/questions a customer submitted, which
        // the merchant can already see and export in the app.
        console.log(`[customers/data_request] ${shop}: customer ${data?.customer?.id}`);
        break;

      case "customers/redact":
        await redactCustomer(shop, data);
        break;

      case "shop/redact":
        await redactShop(shop);
        break;
    }
  } catch (err) {
    // Still answer 200 so Shopify does not retry forever; the error is logged.
    console.error(`[webhooks] ${topic} ${shop} failed:`, err?.message || err);
  }

  return new Response("OK", { status: 200 });
};
