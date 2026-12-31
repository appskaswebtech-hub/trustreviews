// app/routes/app._index.jsx
// Home (admin redesign, December 2026).
// - Until the store is set up: "Get reviews on your store", three steps
//   (app embed on, reviews on product pages, first reviews).
// - After that: the numbers, what needs the merchant's attention, auto-publish.
// The review list and everything on it moved to /app/reviews; the overview
// chart, ratings breakdown and AI report to /app/analytics; the widget list
// to /app/widgets.
import { useEffect, useState } from "react";
import { useFetcher, useLoaderData, useNavigate } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import PageHeader from "../components/PageHeader";
import { PSwitch } from "../components/PolarisFields";
import { backfillOnce } from "../utils/productRatings.server";
import { useActionFeedback } from "../utils/useActionFeedback";

// Widgets that show reviews on the product page (any one counts for step 2).
export const PRODUCT_REVIEW_KEYS = ["write_review", "reviews_summary", "review_list", "review_widget"];

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  // Product rating metafields for products that had reviews before they were kept in sync.
  backfillOnce(session.shop);

  const base = { shop: session.shop, apiKey: process.env.SHOPIFY_API_KEY || "" };
  const store = await db.store.findUnique({
    where: { shop: session.shop },
    select: { id: true, autoPublish: true },
  });
  if (!store) {
    return { ...base, allCount: 0, pendingCount: 0, avgRating: 0, lowNoReply: 0, autoPublish: false };
  }

  const [allCount, pendingCount, ratingGroups, lowNoReply] = await Promise.all([
    db.review.count({ where: { storeId: store.id } }),
    db.review.count({ where: { storeId: store.id, status: "pending" } }),
    db.review.groupBy({ by: ["rating"], where: { storeId: store.id, status: "approved" }, _count: { rating: true } }),
    db.review.count({ where: { storeId: store.id, status: "approved", rating: { lte: 3 }, reply: null } }),
  ]);
  // Average of published reviews, the same number shoppers see.
  const approved = ratingGroups.reduce((n, g) => n + g._count.rating, 0);
  const avgRating = approved ? ratingGroups.reduce((sum, g) => sum + g.rating * g._count.rating, 0) / approved : 0;

  return { ...base, allCount, pendingCount, avgRating, lowNoReply, autoPublish: store.autoPublish };
};

export const action = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  if (form.get("actionType") === "toggleAutoPublish") {
    const autoPublish = form.get("autoPublish") === "true";
    await db.store.upsert({
      where: { shop: session.shop },
      update: { autoPublish },
      create: { shop: session.shop, autoPublish },
    });
    return { ok: true, message: autoPublish ? "New reviews will be published automatically" : "New reviews will wait for your approval" };
  }
  return { ok: false, message: "Unknown action" };
};

/* ─────────────────────────────────────────
   SETUP (three steps)
───────────────────────────────────────── */
// target "mainSection" puts a small block inside the product info section (the
// star block then moves itself under the title, snippets/block-position).
function editorUrl(shop, apiKey, handle, { embed, target = "newAppsSection" } = {}) {
  const id = `${encodeURIComponent(apiKey)}/${encodeURIComponent(handle)}`;
  const base = `https://${shop}/admin/themes/current/editor`;
  return embed
    ? `${base}?context=apps&activateAppId=${id}`
    : `${base}?template=product&addAppBlockId=${id}&target=${target}`;
}
const STAR_URL = (shop, apiKey) => editorUrl(shop, apiKey, "star_rating", { target: "mainSection" });
// Widgets that show stars under the product title (either one counts).
export const TITLE_STAR_KEYS = ["star_rating_badge", "inline_rating"];

// Same call the Widgets page makes before opening the Theme Editor.
function recordInstall(widgetKey) {
  const fd = new FormData();
  fd.set("widgetKey", widgetKey);
  fetch("/app/widgets", { method: "POST", body: fd, keepalive: true }).catch(() => {});
}

function EmbedPreview() {
  return (
    <div className="tr-prev">
      <div style={{ display: "flex", justifyContent: "flex-end" }}><span className="tr-prev-save">Save</span></div>
      <div className="tr-prev-card tr-prev-toggle-row">
        <span>Trust Reviews</span>
        <span className="tr-prev-toggle" aria-hidden="true"><i /></span>
      </div>
    </div>
  );
}

function ProductPreview() {
  return (
    <div className="tr-prev">
      <div className="tr-prev-card" style={{ display: "grid", gridTemplateColumns: "72px 1fr", gap: 12, alignItems: "center" }}>
        <div style={{ height: 64, borderRadius: 6, background: "#c4cfdb" }} />
        <div style={{ display: "grid", gap: 8 }}>
          <div style={{ height: 8, width: "80%", borderRadius: 4, background: "#9ba9b8" }} />
          <span className="tr-prev-stars">★★★★★</span>
          <span className="tr-prev-pill">Write a review</span>
        </div>
      </div>
    </div>
  );
}

function ReviewsPreview() {
  return (
    <div className="tr-prev" style={{ display: "grid", gap: 8 }}>
      {[0, 1].map((i) => (
        <div key={i} className="tr-prev-card" style={{ display: "grid", gap: 6 }}>
          <span className="tr-prev-stars">★★★★★</span>
          <div style={{ height: 6, width: i ? "60%" : "85%", borderRadius: 3, background: "#c4cfdb" }} />
        </div>
      ))}
    </div>
  );
}

function CollectionPreview() {
  return (
    <div className="tr-prev" aria-hidden="true">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="tr-prev-card" style={{ padding: 8, display: "grid", gap: 6 }}>
            <div style={{ height: 44, borderRadius: 4, background: "#c4cfdb" }} />
            <div style={{ height: 6, width: "80%", borderRadius: 3, background: "#9ba9b8" }} />
            <span className="tr-prev-stars" style={{ fontSize: 10 }}>★★★★★</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function TitleStarsPreview() {
  return (
    <div className="tr-prev" aria-hidden="true">
      <div className="tr-prev-card" style={{ display: "grid", gridTemplateColumns: "72px 1fr", gap: 12, alignItems: "center" }}>
        <div style={{ height: 72, borderRadius: 6, background: "#c4cfdb" }} />
        <div style={{ display: "grid", gap: 7 }}>
          <div style={{ height: 9, width: "85%", borderRadius: 4, background: "#303030" }} />
          <span className="tr-prev-stars">★★★★★ <span style={{ color: "#616161", fontSize: 11, letterSpacing: 0 }}>4.8 (24)</span></span>
          <div style={{ height: 7, width: "40%", borderRadius: 4, background: "#9ba9b8" }} />
        </div>
      </div>
    </div>
  );
}

// Product Page Star Rating block: stars under the product title.
function TitleStarsCard({ shop, apiKey, on }) {
  return (
    <s-section accessibilityLabel="Stars under the product title">
      <div className="tr-coll">
        <div>
          <div className="tr-coll-title">
            <strong>Stars under the product title</strong>
            {on && <span className="tr-live-pill tr-live-pill--sm">On</span>}
          </div>
          <span className="tr-coll-text">
            {on
              ? "Shoppers see the product's star rating and review count right under its title."
              : "One click adds the star rating and review count right under the product title. Click Save in the theme editor that opens."}
          </span>
          <div style={{ marginTop: 14 }}>
            {on ? (
              <s-button href={`https://${shop}/admin/themes/current/editor?template=product`} target="_top">Customize</s-button>
            ) : (
              <s-button variant="primary" href={STAR_URL(shop, apiKey)} target="_top" onClick={() => recordInstall("star_rating_badge")}>Turn on</s-button>
            )}
          </div>
        </div>
        <TitleStarsPreview />
      </div>
    </s-section>
  );
}

// Collection Star Ratings (app embed): stars under each product on collection,
// home and search pages. Shows a picture so the merchant sees what one click adds.
function CollectionCard({ shop, apiKey, on }) {
  const url = editorUrl(shop, apiKey, "collection-ratings", { embed: true });
  return (
    <s-section accessibilityLabel="Stars on collection pages">
      <div className="tr-coll">
        <div>
          <div className="tr-coll-title">
            <strong>Stars on collection pages</strong>
            {on && <span className="tr-live-pill tr-live-pill--sm">On</span>}
          </div>
          <span className="tr-coll-text">
            {on
              ? "Shoppers see star ratings under each product on collection, home and search pages."
              : "One click shows star ratings under each product on collection, home and search pages. Click Save in the theme editor that opens."}
          </span>
          <div style={{ marginTop: 14 }}>
            <s-button variant={on ? undefined : "primary"} href={url} target="_top" onClick={on ? undefined : () => recordInstall("collection_ratings")}>
              {on ? "Customize" : "Turn on"}
            </s-button>
          </div>
        </div>
        <CollectionPreview />
      </div>
    </s-section>
  );
}

function SetupView({ shop, apiKey, embedOn, productOn, hasReviews, collectionOn, titleStarsOn }) {
  const navigate = useNavigate();
  const steps = [
    {
      title: "Turn on reviews in your store",
      done: embedOn,
      body: "Your theme editor opens with reviews already switched on. Click Save there, then come back here.",
      action: <s-button variant="primary" href={editorUrl(shop, apiKey, "app-embed", { embed: true })} target="_top">Open theme editor</s-button>,
      preview: <EmbedPreview />,
    },
    {
      title: "Show reviews on product pages",
      done: productOn,
      body: "Your theme editor opens with the reviews block added to your product page. Click Save there, then come back here.",
      action: (
        <s-stack direction="inline" gap="small-200" alignItems="center">
          <s-button variant="primary" href={editorUrl(shop, apiKey, "review")} target="_top" onClick={() => recordInstall("write_review")}>
            Add to product page
          </s-button>
          {!titleStarsOn && (
            <s-button href={STAR_URL(shop, apiKey)} target="_top" onClick={() => recordInstall("star_rating_badge")}>
              Add stars under the title
            </s-button>
          )}
          {!collectionOn && (
            <s-button href={editorUrl(shop, apiKey, "collection-ratings", { embed: true })} target="_top" onClick={() => recordInstall("collection_ratings")}>
              Also show stars on collection pages
            </s-button>
          )}
        </s-stack>
      ),
      preview: <ProductPreview />,
    },
    {
      title: "Get your first reviews",
      done: hasReviews,
      body: "Import the reviews you already have, or ask past customers to leave one.",
      action: (
        <s-stack direction="inline" gap="small-200">
          <s-button variant="primary" onClick={() => navigate("/app/reviews?import=1")}>Import reviews</s-button>
          <s-button onClick={() => navigate("/app/collect-reviews")}>Ask customers</s-button>
        </s-stack>
      ),
      preview: <ReviewsPreview />,
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const firstOpen = steps.findIndex((s) => !s.done);
  const [open, setOpen] = useState(firstOpen);
  // Opens the next step once one is done (e.g. after coming back from the Theme Editor).
  useEffect(() => { setOpen(firstOpen); }, [firstOpen]);

  return (
    <s-stack gap="base">
      <PageHeader title="Get reviews on your store" subtitle="Three steps. You can change anything later." />
      <s-section padding="none" accessibilityLabel="Setup steps">
        <div className="tr-steps-head">
          <span className="tr-steps-count">{doneCount} of {steps.length} done</span>
          <div className="tr-steps-bar" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={doneCount}>
            <div style={{ width: `${(doneCount / steps.length) * 100}%` }} />
          </div>
        </div>
        {steps.map((step, i) => {
          const isOpen = open === i;
          return (
            <div key={step.title} className="tr-step">
              <button type="button" className="tr-step-title" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? -1 : i)}>
                <span className={`tr-step-num${step.done ? " is-done" : ""}`} aria-hidden="true">{step.done ? "✓" : i + 1}</span>
                <span className={step.done ? "is-done" : undefined}>{step.title}</span>
                {step.done && <span className="tr-visually-hidden"> (done)</span>}
              </button>
              {isOpen && (
                <div className="tr-step-body">
                  <div className="tr-step-text">
                    <p>{step.body}</p>
                    <div>{step.action}</div>
                  </div>
                  {step.preview}
                </div>
              )}
            </div>
          );
        })}
      </s-section>
      <p className="tr-help">
        Stuck on a step?{" "}
        <a href="/how-to-install-widgets" target="_blank" rel="noreferrer">See the setup guide</a>
      </p>
    </s-stack>
  );
}

/* ─────────────────────────────────────────
   LIVE (store is set up)
───────────────────────────────────────── */
function LiveView({ live, allCount, pendingCount, avgRating, lowNoReply, autoPublish, shop, apiKey, collectionOn, titleStarsOn }) {
  const navigate = useNavigate();
  const fetcher = useFetcher();
  useActionFeedback(fetcher.data);
  // Shows the new value right away; the loader confirms it after saving.
  const pending = fetcher.formData?.get("autoPublish");
  const isOn = pending != null ? pending === "true" : autoPublish;

  const toggle = (checked) => {
    const fd = new FormData();
    fd.set("actionType", "toggleAutoPublish");
    fd.set("autoPublish", String(checked));
    fetcher.submit(fd, { method: "post" });
  };

  const tasks = [];
  if (pendingCount > 0) {
    tasks.push({
      title: `${pendingCount} new review${pendingCount === 1 ? "" : "s"} to approve`,
      text: "Shoppers can't see them until you approve.",
      button: <s-button variant="primary" onClick={() => navigate("/app/reviews?tab=pending")}>Check reviews</s-button>,
    });
  }
  if (lowNoReply > 0) {
    tasks.push({
      title: "Low ratings without a reply",
      text: "A short reply shows other shoppers you care.",
      button: <s-button onClick={() => navigate("/app/reviews?tab=approved&rating=low&replied=no")}>Reply</s-button>,
    });
  }

  return (
    <s-stack gap="base">
      <PageHeader title="Home">
        {live && <span className="tr-live-pill"><span aria-hidden="true">✓</span> Reviews are live on your store</span>}
      </PageHeader>

      <s-section accessibilityLabel="Review numbers">
        <div className="tr-stats">
          <div><span>Average rating</span><strong>{avgRating.toFixed(1)}</strong></div>
          <div><span>Total reviews</span><strong>{allCount}</strong></div>
          <div><span>Waiting for you</span><strong>{pendingCount}</strong></div>
        </div>
      </s-section>

      <s-section padding="none" accessibilityLabel="Needs your attention">
        <div className="tr-card-head">Needs your attention</div>
        {tasks.length === 0 ? (
          <div className="tr-task">
            <div><strong>You&apos;re all caught up</strong><span>New reviews and low ratings without a reply show up here.</span></div>
          </div>
        ) : tasks.map((task) => (
          <div key={task.title} className="tr-task">
            <div><strong>{task.title}</strong><span>{task.text}</span></div>
            {task.button}
          </div>
        ))}
      </s-section>

      {titleStarsOn != null && <TitleStarsCard shop={shop} apiKey={apiKey} on={titleStarsOn} />}
      {collectionOn != null && <CollectionCard shop={shop} apiKey={apiKey} on={collectionOn} />}

      <s-section accessibilityLabel="Publish new reviews automatically">
        <div className="tr-task tr-task--plain">
          <div>
            <strong>Publish new reviews automatically</strong>
            <span>{isOn ? "On. New reviews go live right away." : "Off. You approve each review before shoppers see it."}</span>
          </div>
          <PSwitch label="Publish new reviews automatically" hideLabel checked={isOn} onChange={toggle} />
        </div>
      </s-section>
    </s-stack>
  );
}

/* ─────────────────────────────────────────
   PAGE
───────────────────────────────────────── */
export default function Home() {
  const data = useLoaderData();
  const theme = useFetcher({ key: "theme-status" });
  useEffect(() => { theme.load("/app/theme-status"); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Coming back from the Theme Editor tab: check the theme again.
  useEffect(() => {
    const onFocus = () => theme.load("/app/theme-status");
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const status = theme.data;
  const embedOn = Boolean(status?.embedOn);
  const productOn = Boolean(status?.widgets?.some((w) => w.active && PRODUCT_REVIEW_KEYS.includes(w.key)));
  // null = theme couldn't be read (the card is then left out).
  const collectionOn = status?.readable ? Boolean(status.widgets?.some((w) => w.active && w.key === "collection_ratings")) : null;
  const titleStarsOn = status?.readable ? Boolean(status.widgets?.some((w) => w.active && TITLE_STAR_KEYS.includes(w.key))) : null;
  const hasReviews = data.allCount > 0;
  const setupDone = embedOn && productOn && hasReviews;

  let view;
  if (!status) {
    view = <s-section><s-text color="subdued">Checking your store…</s-text></s-section>;
  } else if (status.readable && !setupDone) {
    view = <SetupView shop={data.shop} apiKey={data.apiKey} embedOn={embedOn} productOn={productOn} hasReviews={hasReviews} collectionOn={collectionOn} titleStarsOn={titleStarsOn} />;
  } else {
    // Theme can't be read: never block the merchant on the setup screen.
    view = <LiveView live={setupDone} collectionOn={collectionOn} titleStarsOn={titleStarsOn} {...data} />;
  }

  return (
    <s-page>
      {view}
      <style>{HOME_CSS}</style>
    </s-page>
  );
}

const HOME_CSS = `
.tr-visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.tr-steps-head{display:flex;align-items:center;gap:16px;padding:16px 20px;border-bottom:1px solid #ebebeb}
.tr-steps-count{font-weight:650;font-size:14px;color:#303030;white-space:nowrap}
.tr-steps-bar{flex:1;height:8px;border-radius:4px;background:#e3e3e3;overflow:hidden}
.tr-steps-bar>div{height:100%;background:#303030;border-radius:4px;transition:width .3s}
.tr-step+.tr-step{border-top:1px solid #ebebeb}
.tr-step-title{display:flex;align-items:center;gap:12px;width:100%;padding:18px 20px;border:0;background:none;cursor:pointer;font:inherit;font-size:15px;font-weight:650;color:#303030;text-align:left}
.tr-step-title .is-done{color:#616161}
.tr-step-num{flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;border:1.5px solid #8a8a8a;font-size:12px;font-weight:600;color:#303030}
.tr-step-num.is-done{background:#303030;border-color:#303030;color:#fff}
.tr-step-body{display:grid;grid-template-columns:minmax(0,1fr) minmax(220px,280px);gap:24px;align-items:start;padding:0 20px 24px 56px}
.tr-step-text p{margin:0 0 16px;font-size:14px;line-height:1.5;color:#616161}
.tr-prev{background:#f1f1f1;border-radius:12px;padding:16px}
.tr-prev-card{background:#fff;border-radius:8px;padding:12px 14px}
.tr-prev-toggle-row{display:flex;align-items:center;justify-content:space-between;margin-top:12px;font-size:13px;color:#303030}
.tr-prev-save{background:#303030;color:#fff;border-radius:8px;padding:6px 12px;font-size:12px;font-weight:650}
.tr-prev-toggle{position:relative;width:34px;height:20px;border-radius:10px;background:#29845a}
.tr-prev-toggle i{position:absolute;top:3px;right:3px;width:14px;height:14px;border-radius:50%;background:#fff}
.tr-prev-stars{color:#8A6116;font-size:13px;letter-spacing:1px}
.tr-prev-pill{justify-self:start;background:#303030;color:#fff;border-radius:6px;padding:4px 10px;font-size:11px;font-weight:650}
.tr-help{margin:4px 0 0;font-size:14px;color:#616161}
.tr-help a{color:#303030;font-weight:650;text-decoration:underline}
.tr-live-pill{display:inline-flex;align-items:center;gap:6px;background:#cdfee1;color:#0c5132;border-radius:8px;padding:6px 12px;font-size:14px;font-weight:650}
.tr-live-pill--sm{padding:3px 10px;font-size:13px}
.tr-coll{display:grid;grid-template-columns:minmax(0,1fr) minmax(220px,300px);gap:24px;align-items:center}
.tr-coll-title{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.tr-coll-title strong{font-size:15px;font-weight:650;color:#303030}
.tr-coll-text{display:block;font-size:14px;line-height:1.5;color:#616161;margin-top:4px}
.tr-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.tr-stats span{display:block;font-size:14px;color:#616161;margin-bottom:6px}
.tr-stats strong{font-size:30px;line-height:1.1;font-weight:700;color:#303030}
.tr-card-head{padding:16px 20px;font-size:15px;font-weight:650;color:#303030;border-bottom:1px solid #ebebeb}
.tr-task{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:16px 20px}
.tr-task+.tr-task{border-top:1px solid #ebebeb}
.tr-task--plain{padding:0}
.tr-task strong{display:block;font-size:14px;font-weight:650;color:#303030}
.tr-task span{display:block;font-size:14px;color:#616161;margin-top:2px}
@media (max-width:640px){
  .tr-step-body{grid-template-columns:1fr;padding-left:20px}
  .tr-stats{grid-template-columns:1fr}
  .tr-coll{grid-template-columns:1fr}
}
`;
