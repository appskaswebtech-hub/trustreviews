// app/utils/reviewFilters.js
// One definition of the review list filters, shared by the dashboard list,
// "select all pages" bulk actions and CSV export, so they always act on the
// same reviews. Values come from URL params (strings) and are validated here.
const DAY_MS = 24 * 60 * 60 * 1000;

export const FILTER_KEYS = ["rating", "source", "media", "date", "replied"];

export const FILTER_OPTIONS = {
  rating: [
    { value: "", label: "Any rating" },
    { value: "5", label: "5 stars" },
    { value: "4", label: "4 stars" },
    { value: "3", label: "3 stars" },
    { value: "2", label: "2 stars" },
    { value: "1", label: "1 star" },
    { value: "low", label: "1–3 stars" },
  ],
  source: [
    { value: "", label: "Any source" },
    { value: "storefront", label: "From your store" },
    { value: "imported", label: "Imported" },
  ],
  media: [
    { value: "", label: "With or without media" },
    { value: "with", label: "With photo or video" },
    { value: "photo", label: "With photo" },
    { value: "video", label: "With video" },
    { value: "none", label: "Text only" },
  ],
  date: [
    { value: "", label: "Any date" },
    { value: "7", label: "Last 7 days" },
    { value: "30", label: "Last 30 days" },
    { value: "90", label: "Last 90 days" },
    { value: "365", label: "Last 12 months" },
  ],
  replied: [
    { value: "", label: "Replied or not" },
    { value: "no", label: "Not replied yet" },
    { value: "yes", label: "Replied" },
  ],
};

const allowed = (key, value) => FILTER_OPTIONS[key].some((o) => o.value === value && value !== "");

// URLSearchParams | plain object → { rating, source, media, date, replied } with only valid values.
export function parseReviewFilters(params) {
  const get = (k) => (typeof params?.get === "function" ? params.get(k) : params?.[k]);
  const out = {};
  for (const key of FILTER_KEYS) {
    const value = String(get(key) ?? "");
    if (allowed(key, value)) out[key] = value;
  }
  return out;
}

export function countActiveFilters(filters) {
  return FILTER_KEYS.filter((k) => filters?.[k]).length;
}

// Prisma `where` for one store. `tab` is all | approved | pending | rejected.
// `productIds` are local Product ids whose Shopify title matched the search.
export function buildReviewWhere(storeId, { tab = "all", search = "", filters = {}, productIds = [], now = new Date() } = {}) {
  const where = { storeId };
  if (["approved", "pending", "rejected"].includes(tab)) where.status = tab;

  const and = [];
  const term = String(search || "").trim();
  if (term) {
    const or = [
      { customer: { contains: term } },
      { email: { contains: term } },
      { comment: { contains: term } },
      { title: { contains: term } },
    ];
    if (productIds.length) or.push({ productId: { in: productIds } });
    and.push({ OR: or });
  }

  const f = parseReviewFilters(filters);
  if (f.rating === "low") where.rating = { lte: 3 };
  else if (f.rating) where.rating = Number(f.rating);
  if (f.source) where.source = f.source;
  if (f.media === "with") where.mediaUrl = { not: null };
  if (f.media === "photo") Object.assign(where, { mediaUrl: { not: null }, mediaType: { startsWith: "image" } });
  if (f.media === "video") Object.assign(where, { mediaUrl: { not: null }, mediaType: { startsWith: "video" } });
  if (f.media === "none") where.mediaUrl = null;
  if (f.date) where.createdAt = { gte: new Date(new Date(now).getTime() - Number(f.date) * DAY_MS) };
  if (f.replied === "yes") where.reply = { not: null };
  if (f.replied === "no") where.reply = null;

  if (and.length) where.AND = and;
  return where;
}
