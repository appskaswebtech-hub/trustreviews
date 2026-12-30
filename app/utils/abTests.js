// Design A/B tests for showcase review widgets: shared (browser + server).
// Half of the shoppers see the widget's saved design (A), half a second
// design (B); views and clicks are counted per design (tr-track.js) and
// compared with a two-proportion z-test.

// Widgets drawn by reviews-widget.js whose design can be swapped safely.
export const AB_WIDGET_KEYS = [
  "review_widget", "cards_carousel", "single_review", "testimonial_carousel", "videos_carousel",
  "reviews_grid", "happy_customers", "review_snippets", "summary_list", "classic_list",
  "hero_quote_carousel", "coverflow_carousel", "quote_cards_slider",
];

// Designs that can be design B (same labels as the widget page).
export const AB_STYLES = [
  { value: "dark_grid", label: "Dark Grid" },
  { value: "minimal_grid", label: "Minimal Grid" },
  { value: "slider", label: "Slider" },
  { value: "star_summary", label: "Star Summary + Grid" },
  { value: "accent_wall", label: "Accent Wall" },
  { value: "list_view", label: "Review List" },
  { value: "editorial", label: "Editorial / Magazine" },
  { value: "scroll_strip", label: "Horizontal Scroll" },
  { value: "badge_strip", label: "Badge Strip" },
  { value: "quote_fade", label: "Quote Fade" },
  { value: "masonry_wall", label: "Masonry Wall" },
  { value: "classic_list", label: "Classic List" },
  { value: "summary_side", label: "Summary + List" },
  { value: "snippet_rotator", label: "Snippet Rotator" },
  { value: "compact_rows", label: "Compact Rows" },
  { value: "hero_quote", label: "Hero Quote Carousel" },
  { value: "coverflow", label: "Coverflow Carousel" },
  { value: "marquee", label: "Infinite Marquee" },
  { value: "bubble_carousel", label: "Bubble Testimonials" },
  { value: "center_carousel", label: "Center Focus Carousel" },
  { value: "spotlight_slider", label: "Spotlight Slider" },
  { value: "trl_summary_list", label: "Clean: Rating Summary + List" },
  { value: "trl_single", label: "Clean: One Review at a Time" },
  { value: "trl_cards_3d", label: "Clean: 3D Cards Slider" },
  { value: "trl_slider", label: "Clean: Review Cards Slider" },
  { value: "trl_quote_cards", label: "Clean: Customer Quotes Slider" },
  { value: "trl_big_quote", label: "Clean: Big Quote Slider" },
  { value: "trl_highlights", label: "Clean: Review Highlights" },
  { value: "trl_grid", label: "Clean: Reviews Grid" },
  { value: "trl_list", label: "Clean: Simple List" },
  { value: "trl_photos", label: "Clean: Customer Photos Wall" },
];
const STYLE_LABELS = Object.fromEntries(AB_STYLES.map((s) => [s.value, s.label]));
export const styleLabel = (value) => STYLE_LABELS[value] || String(value || "").replace(/_/g, " ");

export const AB_MIN_VIEWS = 100; // per design, before any verdict

// Standard normal CDF (Abramowitz & Stegun 7.1.26 erf approximation).
function normalCdf(z) {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

const pct = (clicks, views) => (views ? Math.round((clicks / views) * 1000) / 10 : null);

// verdict: "early" (too few views), "b" / "a" (that design gets more clicks,
// 95% confidence), or "none" (no clear difference yet).
export function compareArms({ viewsA = 0, clicksA = 0, viewsB = 0, clicksB = 0 }) {
  const rateA = pct(clicksA, viewsA);
  const rateB = pct(clicksB, viewsB);
  const lift = rateA ? Math.round(((rateB - rateA) / rateA) * 1000) / 10 : null;
  if (viewsA < AB_MIN_VIEWS || viewsB < AB_MIN_VIEWS) return { rateA, rateB, lift, confidence: null, verdict: "early" };
  const pA = clicksA / viewsA;
  const pB = clicksB / viewsB;
  const pooled = (clicksA + clicksB) / (viewsA + viewsB);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / viewsA + 1 / viewsB));
  if (!se) return { rateA, rateB, lift, confidence: null, verdict: "none" };
  const z = (pB - pA) / se;
  const pValue = 2 * (1 - normalCdf(Math.abs(z)));
  const confidence = Math.round((1 - pValue) * 1000) / 10;
  const verdict = pValue < 0.05 ? (z > 0 ? "b" : "a") : "none";
  return { rateA, rateB, lift, confidence, verdict };
}
