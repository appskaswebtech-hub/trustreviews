// Review topic heatmap: shared (browser + server) pieces.
// The AI tags each review with the topics it talks about (quality, fit, ...)
// and whether it praises (+), complains (-) or is mixed (~) about each one.
// aggregateTopics turns those tags into a products x topics grid.

export const TOPICS = [
  { key: "quality", label: "Quality" },
  { key: "fit", label: "Size & fit" },
  { key: "shipping", label: "Shipping" },
  { key: "value", label: "Price & value" },
  { key: "design", label: "Look & design" },
  { key: "service", label: "Customer service" },
  { key: "packaging", label: "Packaging" },
  { key: "usability", label: "Ease of use" },
];
const TOPIC_KEYS = new Set(TOPICS.map((t) => t.key));
const SIGNS = { "+": "pos", "-": "neg", "~": "mixed" };

export const TOPIC_PERIOD_DAYS = 90;
export const TOPIC_MAX_ROWS = 10;
const EXAMPLES_PER_CELL = 4;

// "3: quality-, fit+" -> Map(2 => [{topic:"quality", sign:"neg"}, ...]).
// Lines for unknown numbers, unknown topics or bad signs are skipped.
export function parseTopicLines(text, count) {
  const tags = new Map();
  for (const raw of String(text || "").split(/\r?\n/)) {
    const m = raw.trim().replace(/\*\*/g, "").match(/^(\d+)\s*[:.)]\s*(.*)$/);
    if (!m) continue;
    const index = Number(m[1]) - 1;
    if (index < 0 || index >= count || tags.has(index)) continue;
    const found = [];
    const seen = new Set();
    for (const part of m[2].toLowerCase().split(/[,;]/)) {
      const p = part.trim().match(/^([a-z]+)\s*([+\-~])$/);
      if (!p || !TOPIC_KEYS.has(p[1]) || seen.has(p[1])) continue;
      seen.add(p[1]);
      found.push({ topic: p[1], sign: SIGNS[p[2]] });
    }
    tags.set(index, found); // "none" -> [] (read, no topics)
  }
  return tags;
}

export function excerpt(text, max = 160) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

const emptyCells = () => Object.fromEntries(TOPICS.map((t) => [t.key, { n: 0, pos: 0, neg: 0, mixed: 0, examples: [] }]));

// reviews: [{ id, rating, comment, productId, shopifyProductId }]
// tagsByIndex: Map(index in reviews => [{ topic, sign }])
// Returns { rows, tagged } — rows[0] is all products, then the products
// with the most tagged reviews (up to maxRows).
export function aggregateTopics(reviews, tagsByIndex, { maxRows = TOPIC_MAX_ROWS } = {}) {
  const all = { key: "all", productId: null, shopifyProductId: null, reviews: 0, cells: emptyCells() };
  const byProduct = new Map();
  let tagged = 0;
  reviews.forEach((review, index) => {
    const tags = tagsByIndex.get(index);
    if (!tags || !tags.length) return;
    tagged++;
    const targets = [all];
    if (review.productId != null) {
      if (!byProduct.has(review.productId)) {
        byProduct.set(review.productId, {
          key: `p${review.productId}`, productId: review.productId,
          shopifyProductId: review.shopifyProductId || null, reviews: 0, cells: emptyCells(),
        });
      }
      targets.push(byProduct.get(review.productId));
    }
    for (const row of targets) {
      row.reviews++;
      for (const { topic, sign } of tags) {
        const cell = row.cells[topic];
        cell.n++;
        cell[sign]++;
        if (cell.examples.length < EXAMPLES_PER_CELL) {
          cell.examples.push({ id: review.id, rating: review.rating, sign, text: excerpt(review.comment) });
        }
      }
    }
  });
  const products = [...byProduct.values()]
    .sort((a, b) => b.reviews - a.reviews || a.productId - b.productId)
    .slice(0, maxRows);
  return { rows: [all, ...products], tagged };
}

// -1 (all complaints) .. +1 (all praise); null when nobody mentions it.
export function cellScore(cell) {
  if (!cell || !cell.n) return null;
  return (cell.pos - cell.neg) / cell.n;
}

// Diverging scale: red = complaints, gray = mixed, blue = praise.
// Text colors are picked for contrast on each fill.
export const TONES = [
  { key: "neg2", label: "Mostly complaints", bg: "#b42324", fg: "#ffffff" },
  { key: "neg1", label: "More complaints", bg: "#f5b3b3", fg: "#191919" },
  { key: "mid", label: "Mixed", bg: "#e4e4e4", fg: "#191919" },
  { key: "pos1", label: "More praise", bg: "#9dc8f7", fg: "#191919" },
  { key: "pos2", label: "Mostly praise", bg: "#1b64be", fg: "#ffffff" },
];

export function cellTone(cell) {
  const score = cellScore(cell);
  if (score == null) return null;
  if (score <= -0.6) return TONES[0];
  if (score < -0.2) return TONES[1];
  if (score <= 0.2) return TONES[2];
  if (score < 0.6) return TONES[3];
  return TONES[4];
}

export function cellSummary(cell) {
  if (!cell || !cell.n) return "Not mentioned";
  const parts = [];
  if (cell.neg) parts.push(`${cell.neg} complaint${cell.neg === 1 ? "" : "s"}`);
  if (cell.pos) parts.push(`${cell.pos} praise`);
  if (cell.mixed) parts.push(`${cell.mixed} mixed`);
  return `${cell.n} mention${cell.n === 1 ? "" : "s"}: ${parts.join(", ")}`;
}
