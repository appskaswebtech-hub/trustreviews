// Sample data for the Shopify Theme Editor.
//
// When a merchant adds a Trust Reviews block in the Theme Editor before the
// store (or the product being previewed) has any reviews, the block would
// render empty. Storefront scripts add `designMode=1` to their
// /apps/review requests only while `Shopify.designMode` is true, and
// `withDemoData` then fills an empty answer with these samples, flagged
// `demo: true`. Live storefront requests never carry the flag, so shoppers
// only ever see real reviews.

const DAY = 24 * 60 * 60 * 1000;

function mediaBase() {
  return (process.env.SHOPIFY_APP_URL || process.env.APP_URL || "").replace(/\/+$/, "");
}

function demoReviews() {
  const base = mediaBase();
  const photo = (n) => (base ? { mediaUrl: `${base}/demo/review-photo-${n}.svg`, mediaType: "image/svg+xml", fileName: `review-photo-${n}.svg` } : {});
  const now = Date.now();
  // Product-neutral text: the same samples show on any product being previewed.
  const rows = [
    { customer: "Emily R.", rating: 5, title: "Exactly what I hoped for", comment: "Great quality and it arrived quickly. I use it every day and it still looks brand new.", likes: 12, ...photo(1) },
    { customer: "James K.", rating: 4, title: "Great quality", comment: "Well made and works as described. Took a little getting used to, but very happy overall.", likes: 4 },
    { customer: "Sofia M.", rating: 5, title: "Will buy again", comment: "Exactly as pictured, fast shipping, and even better in person.", likes: 8, reply: "Thank you Sofia! We're so glad you love it.", ...photo(2) },
    { customer: "Nina T.", rating: 5, title: "Worth every penny", comment: "Easy to use, holds up well, and looks great. Would recommend to friends.", likes: 6, ...photo(3) },
    { customer: "Daniel P.", rating: 4, title: "Good value", comment: "Nice design and solid build. Delivery took a couple of extra days.", likes: 1 },
    { customer: "Aisha P.", rating: 5, title: "Buying another one", comment: "Feels premium and works perfectly. Already ordered a second one as a gift.", likes: 3, ...photo(4) },
    { customer: "Marco L.", rating: 5, title: "Use it every day", comment: "Still like new after weeks of daily use. Easy to look after too.", likes: 5 },
    { customer: "Priya S.", rating: 4, title: "Lovely gift", comment: "Bought this as a gift and it was a hit. Beautiful packaging.", likes: 2 },
  ];
  return rows.map((r, i) => ({
    id: `demo-${i + 1}`,
    dislikes: 0,
    mediaUrl: null,
    mediaType: null,
    fileName: null,
    reply: null,
    sentiment: r.rating >= 4 ? "positive" : "neutral",
    isVerified: i % 3 !== 1, // samples show what the badge looks like
    ...r,
    repliedAt: r.reply ? new Date(now - (i * 3 + 1) * DAY).toISOString() : null,
    createdAt: new Date(now - (i * 3 + 2) * DAY).toISOString(),
  }));
}

const DEMO_QUESTIONS = [
  { customer: "Darlene R.", question: "How long does delivery take?", answer: "Most orders arrive within 3–7 business days." },
  { customer: "Marcus L.", question: "Can I return it if it isn't right for me?", answer: "Yes, contact us within 30 days of delivery and we'll help with a return." },
  { customer: "Hannah W.", question: "Do you ship internationally?", answer: "Yes, we ship to many countries. Delivery times are shown at checkout." },
];

export function isDemoRequest(url) {
  return url.searchParams.get("designMode") === "1";
}

const avg = (list) => list.reduce((s, r) => s + r.rating, 0) / list.length;

// Takes the loader's Response; returns it unchanged unless the request came
// from the Theme Editor and the answer is empty.
export async function withDemoData(response, url) {
  if (!isDemoRequest(url)) return response;
  if (!(response instanceof Response)) return response;
  if (!(response.headers.get("content-type") || "").includes("application/json")) return response;

  let body;
  try { body = await response.clone().json(); } catch { return response; }

  const type = url.searchParams.get("type");
  let changed = false;

  if (!type && Array.isArray(body.reviews) && body.reviews.length === 0) {
    const reviews = demoReviews();
    Object.assign(body, { reviews, total: reviews.length, verifiedTotal: reviews.filter((r) => r.isVerified).length, averageRating: avg(reviews), page: 1, limit: reviews.length });
    changed = true;
  } else if (type === "happy-page" && !body.total) {
    // Only the first page; "Show more" then finds nothing more.
    const base = mediaBase();
    const product = (title, n) => ({ title, url: null, image: base ? `${base}/demo/review-photo-${n}.svg` : "" });
    const products = [product("Sample product A", 1), product("Sample product B", 3), product("Sample product C", 2)];
    const reviews = (body.page ? [] : demoReviews()).map((r, i) => ({ ...r, product: products[i % products.length] }));
    const all = demoReviews();
    const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const r of all) distribution[r.rating]++;
    Object.assign(body, { reviews, total: all.length, matching: all.length, averageRating: avg(all), distribution, hasMore: false });
    changed = true;
  } else if (type === "store-totals" && !body.total) {
    Object.assign(body, { total: 128, averageRating: 4.8 });
    changed = true;
  } else if (type === "questions" && Array.isArray(body.questions) && body.questions.length === 0) {
    const now = Date.now();
    body.questions = DEMO_QUESTIONS.map((q, i) => ({
      id: `demo-q-${i + 1}`, ...q,
      createdAt: new Date(now - (i * 4 + 3) * DAY).toISOString(),
      answeredAt: new Date(now - (i * 4 + 2) * DAY).toISOString(),
    }));
    changed = true;
  } else if (type === "ai-summary" && !body.summary) {
    Object.assign(body, {
      summary: "Customers praise the quality and say it looks just like the photos. Many mention fast shipping and that it is easy to use. A few would like more options to choose from.",
      reviewCount: 8,
    });
    changed = true;
  }

  if (!changed) return response;
  body.demo = true;
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store");
  headers.delete("content-length");
  return new Response(JSON.stringify(body), { status: response.status, headers });
}
