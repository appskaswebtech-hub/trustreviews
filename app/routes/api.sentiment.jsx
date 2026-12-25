import { authenticate } from "../shopify.server";
import db from "../db.server";
import { AiError, AI_NOT_CONNECTED, isAiConfigured, classifySentiment } from "../utils/ai.server";

export async function action({ request }) {
  const { session } = await authenticate.admin(request);

  if (!(await isAiConfigured(session.shop))) {
    return Response.json({ success: false, message: AI_NOT_CONNECTED }, { status: 400 });
  }

  const body = await request.json();
  const reviewId = Number(body.reviewId);

  const store = await db.store.findUnique({ where: { shop: session.shop }, select: { id: true } });
  if (!store) {
    return Response.json({ success: false, message: "Store not found" }, { status: 404 });
  }

  const review = await db.review.findFirst({
    where: { id: reviewId, storeId: store.id },
    select: { id: true, rating: true, comment: true },
  });
  if (!review) {
    return Response.json({ success: false, message: "Review not found" }, { status: 404 });
  }

  try {
    const sentiment = await classifySentiment({ shop: session.shop, review });

    await db.review.update({
      where: { id: review.id },
      data: { sentiment, sentimentAt: new Date() },
    });

    return Response.json({ success: true, sentiment });
  } catch (err) {
    if (err instanceof AiError) return Response.json({ success: false, message: err.message }, { status: 400 });
    console.error("[sentiment error]", err);
    return Response.json({ success: false, message: "Sentiment could not be checked. Please try again." }, { status: 500 });
  }
}
