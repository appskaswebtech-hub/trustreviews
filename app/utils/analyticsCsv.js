// Rows for the Analytics CSV export (app/routes/app.export-analytics.jsx).
// titleFor is passed in so this file has no server-only imports.

const blank = (v) => (v == null ? "" : v);

export function dailyRows(series, bucketDays) {
  const weekly = bucketDays > 1;
  const header = [
    weekly ? "Week starting" : "Date",
    ...(weekly ? ["Week ending"] : []),
    "Reviews collected",
    "Average rating (published)",
    "Reply rate (%)",
    "Photo & video (%)",
    "Previous period: reviews collected",
    "Previous period: average rating",
    "Previous period: reply rate (%)",
    "Previous period: photo & video (%)",
  ];
  const rows = series.map((d) => [
    d.date,
    ...(weekly ? [d.endDate || d.date] : []),
    d.count,
    blank(d.avgRating),
    blank(d.replyRate),
    blank(d.mediaRate),
    d.prevCount,
    blank(d.prevAvgRating),
    blank(d.prevReplyRate),
    blank(d.prevMediaRate),
  ]);
  return [header, ...rows];
}

export function productRows(products, titleOf) {
  const header = [
    "Product",
    "Shopify product ID",
    "Reviews",
    "Average rating",
    "1-2 star reviews",
    "Previous period: reviews",
    "Previous period: average rating",
    "Rating change",
  ];
  const rows = products.map((p) => [
    titleOf(p.shopifyProductId),
    blank(p.shopifyProductId),
    p.count,
    p.avgRating,
    p.low,
    p.prevCount,
    blank(p.prevAvgRating),
    blank(p.ratingChange),
  ]);
  return [header, ...rows];
}
