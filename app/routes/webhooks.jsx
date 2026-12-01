import crypto from "crypto";
import prisma from "../db.server";

// Every table keyed by the shop domain. Store-linked tables (products,
// reviews, questions, AI summaries, translations, votes) are removed by the
// Store delete through onDelete: Cascade.
const SHOP_KEYED_MODELS = [
  "widgetInstall", "widgetBlockAssignment", "reviewFormSettings", "reviewListSettings",
  "reviewCoupon", "shopPlan", "widgetSettings", "storeApiKey", "integration",
  "googleReviewsWidget", "googleBusinessConnection", "socialConnection", "socialOAuthState",
  "socialVideo", "googleOAuthState", "googleFullReview", "storeCustomCode",
  "widgetTemplate", "widget", "session",
];

// customers/redact: erase what the app holds about one customer in one shop —
// the reviews and questions they submitted (matched by email) and their
// helpful/not-helpful votes (stored as "c:<customer id>").
async function redactCustomer(shop, data) {
  const store = await prisma.store.findUnique({ where: { shop } });
  if (!store) return;
  const email = data?.customer?.email?.trim();
  const customerId = data?.customer?.id;
  if (email) {
    const reviews = await prisma.review.deleteMany({ where: { storeId: store.id, email } });
    const questions = await prisma.question.deleteMany({ where: { storeId: store.id, email } });
    console.log(`[customers/redact] ${shop}: deleted ${reviews.count} reviews, ${questions.count} questions`);
  }
  if (customerId) {
    await prisma.reviewVote.deleteMany({
      where: { voterId: `c:${customerId}`, review: { storeId: store.id } },
    });
  }
}

// shop/redact (sent 48 hours after uninstall): delete everything for the shop.
async function redactShop(shop) {
  for (const model of SHOP_KEYED_MODELS) {
    try {
      await prisma[model].deleteMany({ where: { shop } });
    } catch (err) {
      console.error(`[shop/redact] ${shop}: ${model} delete failed:`, err?.message || err);
    }
  }
  await prisma.store.deleteMany({ where: { shop } });
  console.log(`[shop/redact] ${shop}: all shop data deleted`);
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
