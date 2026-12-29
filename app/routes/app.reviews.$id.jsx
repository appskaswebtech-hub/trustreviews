// /app/reviews/:id — one review in full: text (and the original if it was
// edited), rating, product, source, media, spam signals, moderation, reply
// with an AI draft, translation, and the moderation log / edit history.
// UI: Polaris web components.
import { useEffect, useRef, useState } from "react";
import { queueRatingSync } from "../utils/productRatings.server";
import { useLoaderData, useFetcher, Link } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import { AiError, draftReply, translateText, isAiConfigured } from "../utils/ai.server";
import { TRANSLATE_LANGUAGES } from "../utils/aiLanguages";
import { getReviewEvents, logReviewEvent } from "../utils/reviewLog.server";
import { spamSignals } from "../utils/reviewSignals";
import { HIDE_REASONS } from "../utils/hideReasons";
import { useActionFeedback } from "../utils/useActionFeedback";
import PolarisSelect from "../components/PolarisSelect";
import LocalDate from "../components/LocalDate";

const DAY_MS = 24 * 60 * 60 * 1000;

async function loadReview(request, params) {
  const { admin, session } = await authenticate.admin(request);
  const id = Number(params.id);
  const store = await db.store.findUnique({ where: { shop: session.shop }, select: { id: true } });
  const review = Number.isInteger(id) && store
    ? await db.review.findFirst({ where: { id, storeId: store.id }, include: { product: { select: { shopifyProductId: true } } } })
    : null;
  if (!review) throw new Response("Review not found", { status: 404 });
  return { admin, session, store, review };
}

async function productTitle(admin, shopifyProductId) {
  if (!shopifyProductId || !/^\d+$/.test(shopifyProductId)) return null;
  try {
    const res = await admin.graphql(`{ product(id:"gid://shopify/Product/${shopifyProductId}"){ title } }`);
    const json = await res.json();
    return json?.data?.product?.title || null;
  } catch {
    return null;
  }
}

export async function loader({ request, params }) {
  const { admin, session, store, review } = await loadReview(request, params);
  const [title, duplicateCount, sameEmailRecent, events, isPro] = await Promise.all([
    productTitle(admin, review.product?.shopifyProductId),
    review.comment && review.comment.trim().length >= 12
      ? db.review.count({ where: { storeId: store.id, comment: review.comment, id: { not: review.id } } })
      : 0,
    review.email
      ? db.review.count({
          where: {
            storeId: store.id, email: review.email,
            createdAt: { gte: new Date(new Date(review.createdAt).getTime() - DAY_MS), lte: new Date(new Date(review.createdAt).getTime() + DAY_MS) },
          },
        })
      : 0,
    getReviewEvents(review.id),
    hasAdvancedAccess(session.shop),
  ]);
  // The oldest "edited" entry holds the text the customer wrote.
  const firstEdit = [...events].reverse().find((e) => e.action === "edited");

  return {
    review: {
      id: review.id, customer: review.customer, email: review.email, rating: review.rating,
      title: review.title, comment: review.comment, status: review.status, hideReason: review.hideReason,
      source: review.source, mediaUrl: review.mediaUrl, mediaType: review.mediaType,
      reply: review.reply, repliedAt: review.repliedAt, createdAt: review.createdAt, updatedAt: review.updatedAt,
      sentiment: review.sentiment, tags: review.tags,
    },
    originalComment: firstEdit?.before ?? null,
    productTitle: title,
    productId: review.product?.shopifyProductId || null,
    signals: spamSignals(review, { duplicateCount, sameEmailRecent }),
    events,
    isPro,
    aiEnabled: await isAiConfigured(session.shop),
    shop: session.shop,
  };
}

export async function action({ request, params }) {
  const { admin, session, store, review } = await loadReview(request, params);
  const form = await request.formData();
  const intent = String(form.get("intent") || "");

  if (intent === "approve" || intent === "reject") {
    const hideReason = intent === "reject" && form.get("hideReason") ? String(form.get("hideReason")) : null;
    if (hideReason && !HIDE_REASONS.some((r) => r.value === hideReason)) return { ok: false, message: "Choose a reason from the list." };
    await db.review.updateMany({
      where: { id: review.id, storeId: store.id },
      data: intent === "approve" ? { status: "approved", hideReason: null } : { status: "rejected", hideReason },
    });
    if (review.status !== (intent === "approve" ? "approved" : "rejected") || hideReason !== review.hideReason) {
      await logReviewEvent(review.id, intent === "approve" ? "approved" : "rejected", { note: hideReason });
    }
    if (review.productId) queueRatingSync(session.shop, [review.productId]);
    return { ok: true, message: intent === "approve" ? "Review published" : "Review hidden" };
  }

  if (intent === "save_reply") {
    const reply = String(form.get("reply") || "").trim().slice(0, 5000);
    await db.review.updateMany({
      where: { id: review.id, storeId: store.id },
      data: reply ? { reply, repliedAt: new Date() } : { reply: null, repliedAt: null },
    });
    if ((review.reply || "") !== reply) {
      await logReviewEvent(review.id, reply ? "replied" : "reply_removed", { before: review.reply, after: reply || null, note: form.get("fromAi") === "1" ? "Started from an AI draft" : null });
    }
    return { ok: true, message: reply ? "Reply saved" : "Reply removed" };
  }

  if (intent === "ai_draft" || intent === "translate") {
    if (!(await hasAdvancedAccess(session.shop))) return { ok: false, message: "AI tools are part of the Advanced plan." };
    try {
      if (intent === "ai_draft") {
        const draft = await draftReply({
          shop: session.shop,
          review,
          productTitle: await productTitle(admin, review.product?.shopifyProductId),
          storeName: session.shop.replace(".myshopify.com", ""),
        });
        return { ok: true, draft };
      }
      const target = String(form.get("target") || "en");
      const parts = [review.title, review.comment].filter(Boolean).join("\n\n");
      const translation = await translateText({ shop: session.shop, text: parts, target });
      return { ok: true, translation, target };
    } catch (error) {
      if (error instanceof AiError) return { ok: false, message: error.message };
      console.error("[review detail] AI failed:", error);
      return { ok: false, message: "The AI could not finish. Please try again." };
    }
  }

  return { ok: false, message: "Unknown action." };
}

const EVENT_LABELS = {
  approved: "Published",
  rejected: "Hidden",
  edited: "Review text edited",
  replied: "Reply saved",
  reply_removed: "Reply removed",
  tagged: "Tags changed",
  product_assigned: "Product changed",
};
const SOURCE_LABELS = { storefront: "From your store", imported: "Imported" };
const STATUS_TONES = { approved: "success", pending: "warning", rejected: "critical" };
const STATUS_LABELS = { approved: "Published", pending: "Waiting for approval", rejected: "Hidden" };
const LANGUAGE_OPTIONS = Object.entries(TRANSLATE_LANGUAGES).map(([value, label]) => ({ value, label }));
const stars = (n) => "★★★★★".slice(0, n) + "☆☆☆☆☆".slice(0, 5 - n);

// <s-text-area> value + input events through a ref (React 18 + web components).
function useTextArea(value, setValue) {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const onInput = (e) => setValue(e.currentTarget.value ?? "");
    node.addEventListener("input", onInput);
    node.addEventListener("change", onInput);
    return () => {
      node.removeEventListener("input", onInput);
      node.removeEventListener("change", onInput);
    };
  }, [setValue]);
  useEffect(() => {
    if (ref.current && ref.current.value !== value) ref.current.value = value;
  }, [value]);
  return ref;
}

export default function ReviewDetailPage() {
  const { review, originalComment, productTitle: title, productId, signals, events, isPro, aiEnabled, shop } = useLoaderData();
  const moderate = useFetcher();
  const replyFetcher = useFetcher();
  const aiFetcher = useFetcher();
  const translateFetcher = useFetcher();
  useActionFeedback(moderate.data);
  useActionFeedback(replyFetcher.data);
  useActionFeedback(aiFetcher.data, { silent: (r) => Boolean(r.draft) });
  useActionFeedback(translateFetcher.data, { silent: (r) => Boolean(r.translation) });

  const [reply, setReply] = useState(review.reply || "");
  const [fromAi, setFromAi] = useState(false);
  const [hideReason, setHideReason] = useState("");
  const [target, setTarget] = useState("en");
  const replyRef = useTextArea(reply, setReply);

  useEffect(() => { setReply(review.reply || ""); }, [review.reply]);
  useEffect(() => {
    if (aiFetcher.data?.draft) {
      setReply(aiFetcher.data.draft);
      setFromAi(true);
    }
  }, [aiFetcher.data]);

  const flag = (on) => (on ? "" : undefined);
  const submitModeration = (intent) => moderate.submit({ intent, hideReason }, { method: "post" });
  const saveReply = () => replyFetcher.submit({ intent: "save_reply", reply, fromAi: fromAi ? "1" : "0" }, { method: "post" });
  const isVideo = review.mediaType?.startsWith("video/");
  const replyChanged = reply.trim() !== (review.reply || "").trim();
  const aiAllowed = isPro && aiEnabled;

  return (
    <s-page>
      <s-section heading="Review">
        <s-stack gap="base">
          <s-stack direction="inline" alignItems="center" gap="small">
            <s-text type="strong">{`${stars(review.rating)} ${review.rating}/5`}</s-text>
            <s-badge tone={STATUS_TONES[review.status]}>{STATUS_LABELS[review.status] || review.status}</s-badge>
            <s-badge>{SOURCE_LABELS[review.source] || review.source}</s-badge>
            {signals.possibleSpam && <s-badge tone="warning">Possible spam</s-badge>}
          </s-stack>
          {review.title && <s-heading>{review.title}</s-heading>}
          <s-paragraph>{review.comment}</s-paragraph>
          {originalComment != null && originalComment !== review.comment && (
            <s-box padding="small" background="subdued" borderRadius="base">
              <s-stack gap="small-200">
                <s-text type="strong">Original text from the customer</s-text>
                <s-text>{originalComment}</s-text>
              </s-stack>
            </s-box>
          )}
          {review.mediaUrl && (
            isVideo ? (
              <video src={review.mediaUrl} controls preload="metadata" style={{ maxWidth: "100%", maxHeight: 320, borderRadius: 8 }}>
                <track kind="captions" />
              </video>
            ) : (
              <img src={review.mediaUrl} alt={`Uploaded by ${review.customer}`} loading="lazy" style={{ maxWidth: "100%", maxHeight: 320, borderRadius: 8, objectFit: "contain" }} />
            )
          )}
          {signals.reasons.length > 0 && (
            <s-banner tone={signals.possibleSpam ? "warning" : "info"} heading={signals.possibleSpam ? "This review may be spam" : "Worth a look"}>
              {`${signals.reasons.join(" · ")}. Nothing is hidden automatically; hide it below if it is not genuine.`}
            </s-banner>
          )}
        </s-stack>
      </s-section>

      <s-section heading="Reply">
        <s-stack gap="base">
          <s-text-area ref={replyRef} label="Public reply" rows={5} maxLength={5000} details="Shown under the review on your store." />
          {fromAi && replyChanged && <s-text color="subdued">AI draft. Read and edit it before saving.</s-text>}
          <s-stack direction="inline" gap="small">
            <s-button variant="primary" onClick={saveReply} loading={flag(replyFetcher.state !== "idle")} disabled={flag(!replyChanged)}>
              {reply.trim() || !review.reply ? "Save reply" : "Remove reply"}
            </s-button>
            {aiAllowed && (
              <s-button onClick={() => aiFetcher.submit({ intent: "ai_draft" }, { method: "post" })} loading={flag(aiFetcher.state !== "idle")}>
                Draft reply with AI
              </s-button>
            )}
          </s-stack>
          {!isPro && <s-text color="subdued">AI reply drafts are part of the Advanced plan. <Link to="/app/billing">See plans</Link></s-text>}
          {isPro && !aiEnabled && <s-text color="subdued">Connect your AI (ChatGPT, Claude or Gemini) under Integrations to use AI tools.</s-text>}
        </s-stack>
      </s-section>

      {aiAllowed && (
        <s-section heading="Translate">
          <s-stack gap="base">
            <s-stack direction="inline" gap="small" alignItems="end">
              <div style={{ minWidth: 200 }}>
                <PolarisSelect label="Translate into" value={target} options={LANGUAGE_OPTIONS} onChange={setTarget} />
              </div>
              <s-button onClick={() => translateFetcher.submit({ intent: "translate", target }, { method: "post" })} loading={flag(translateFetcher.state !== "idle")}>
                Translate
              </s-button>
            </s-stack>
            {translateFetcher.data?.translation && (
              <s-box padding="small" background="subdued" borderRadius="base">
                <s-stack gap="small-200">
                  <s-text type="strong">{`${TRANSLATE_LANGUAGES[translateFetcher.data.target]} (AI translation, for you only)`}</s-text>
                  <s-text>{translateFetcher.data.translation}</s-text>
                </s-stack>
              </s-box>
            )}
          </s-stack>
        </s-section>
      )}

      <s-section slot="aside" heading="Moderation">
        <s-stack gap="base">
          <s-text>{`Status: ${STATUS_LABELS[review.status] || review.status}`}</s-text>
          {review.status === "rejected" && review.hideReason && (
            <s-text color="subdued">{`Reason: ${HIDE_REASONS.find((r) => r.value === review.hideReason)?.label || review.hideReason}`}</s-text>
          )}
          {review.status !== "approved" && (
            <s-button variant="primary" onClick={() => submitModeration("approve")} loading={flag(moderate.state !== "idle")}>Publish</s-button>
          )}
          {review.status !== "rejected" && (
            <>
              <PolarisSelect
                label="Reason for hiding (optional)"
                value={hideReason}
                options={[{ value: "", label: "No reason" }, ...HIDE_REASONS]}
                onChange={setHideReason}
              />
              <s-button tone="critical" onClick={() => submitModeration("reject")} loading={flag(moderate.state !== "idle")}>Hide</s-button>
            </>
          )}
        </s-stack>
      </s-section>

      <s-section slot="aside" heading="Details">
        <s-stack gap="small">
          <s-text>{`Customer: ${review.customer}`}</s-text>
          {review.email && <s-text>{`Email: ${review.email}`}</s-text>}
          <s-text>
            Product:{" "}
            {productId ? (
              <s-link href={`https://${shop}/admin/products/${productId}`} target="_blank">{title || `#${productId}`}</s-link>
            ) : "Not assigned"}
          </s-text>
          <s-text>{`Source: ${SOURCE_LABELS[review.source] || review.source}`}</s-text>
          <s-text>Written: <LocalDate value={review.createdAt} /></s-text>
          {review.repliedAt && <s-text>Replied: <LocalDate value={review.repliedAt} /></s-text>}
          {review.tags && <s-text>{`Tags: ${review.tags}`}</s-text>}
          <s-text color="subdued">
            {review.source === "imported"
              ? "Imported reviews came from a file you uploaded, not from a purchase checked by Trust Reviews."
              : "Written on your store through the review form."}
          </s-text>
        </s-stack>
      </s-section>

      <s-section slot="aside" heading="History">
        {events.length ? (
          <s-stack gap="small">
            {events.map((e) => (
              <s-box key={e.id} padding="small" background="subdued" borderRadius="base">
                <s-stack gap="small-200">
                  <s-text type="strong">{EVENT_LABELS[e.action] || e.action}</s-text>
                  <s-text color="subdued"><LocalDate value={e.createdAt} /></s-text>
                  {e.note && <s-text color="subdued">{HIDE_REASONS.find((r) => r.value === e.note)?.label || e.note}</s-text>}
                  {e.action === "edited" && e.before && <s-text color="subdued">{`Before: ${e.before.length > 140 ? `${e.before.slice(0, 140)}…` : e.before}`}</s-text>}
                </s-stack>
              </s-box>
            ))}
          </s-stack>
        ) : (
          <s-text color="subdued">No changes yet. Publishing, hiding, edits and replies are listed here.</s-text>
        )}
      </s-section>
    </s-page>
  );
}
