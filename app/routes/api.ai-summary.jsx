import { authenticate } from "../shopify.server";
import db from "../db.server";
import { AiError, AI_NOT_CONNECTED, isAiConfigured, summarizeReviews } from "../utils/ai.server";

export async function action({ request }) {
  const { session } = await authenticate.admin(request);

  if (!(await isAiConfigured(session.shop))) {
    return Response.json({ success: false, message: AI_NOT_CONNECTED }, { status: 400 });
  }

  const body = await request.json();
  const productId = Number(body.productId);

  const store = await db.store.findUnique({ where: { shop: session.shop }, select: { id: true } });
  if (!store) {
    return Response.json({ success: false, message: "Store not found" }, { status: 404 });
  }

  const product = await db.product.findFirst({
    where: { id: productId, storeId: store.id },
    select: { id: true },
  });
  if (!product) {
    return Response.json({ success: false, message: "Product not found" }, { status: 404 });
  }

  const reviews = await db.review.findMany({
    where: { storeId: store.id, productId: product.id, status: "approved" },
    select: { rating: true, comment: true },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  if (!reviews.length) {
    return Response.json(
      { success: false, message: "No approved reviews to summarize yet" },
      { status: 400 },
    );
  }

  try {
    const summary = await summarizeReviews({ shop: session.shop, reviews });

    await db.aiSummary.upsert({
      where: { storeId_productId: { storeId: store.id, productId: product.id } },
      update: { summary, reviewCount: reviews.length, generatedAt: new Date() },
      create: { storeId: store.id, productId: product.id, summary, reviewCount: reviews.length },
    });

    return Response.json({ success: true, summary, reviewCount: reviews.length });
  } catch (err) {
    if (err instanceof AiError) return Response.json({ success: false, message: err.message }, { status: 400 });
    console.error("[ai-summary error]", err);
    return Response.json({ success: false, message: "The summary could not be generated. Please try again." }, { status: 500 });
  }
}
