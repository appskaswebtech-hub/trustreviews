// Template gallery: ready-made Page Builder (My Custom Design) layouts made by
// Trust Reviews. Installing one copies complete blocks (builder defaults +
// these changes) into the store's own templates, where they can be edited.
// Previews are layout sketches only: no sample reviews.
import { buildBlock as b } from "./builderBlocks";

const center = { align: "center", textAlign: "center" };

export const GALLERY = [
  {
    id: "clean-classic",
    name: "Clean Classic",
    description: "Big rating summary with the breakdown, filters, and a three-column grid of review cards.",
    accent: "#1f2937",
    build: (a) => [
      b("heading", { text: "Customer Reviews" }),
      b("summary", { style: "large", showBreakdown: true, accentColor: a }),
      b("filter", { accentColor: a }),
      b("sort"),
      b("review_list", { layout: "grid", columns: 3, accentColor: a, cardShadow: "soft" }),
      b("write_review", { bg: a }),
    ],
  },
  {
    id: "minimal-list",
    name: "Minimal List",
    description: "A quiet, text-first list: small heading, compact summary and one review per row.",
    accent: "#111111",
    build: (a) => [
      b("heading", { text: "Reviews", fontSize: 22, fontWeight: "700" }),
      b("summary", { style: "minimal", accentColor: a }),
      b("divider"),
      b("review_list", { layout: "list", columns: 1, cardShadow: "none", cardBorder: "#eeeeee", cardRadius: 0, accentColor: a, showAvatar: false }),
      b("write_review", { bg: "transparent", color: a, outline: true }),
    ],
  },
  {
    id: "photo-first",
    name: "Photo First",
    description: "Customer photos up top, then a masonry wall of reviews. Best for stores with many photo reviews.",
    accent: "#0f766e",
    build: (a) => [
      b("heading", { text: "Seen on our customers", ...center }),
      b("photo_grid", { columns: 5, gap: 6 }),
      b("summary", { style: "compact", accentColor: a, ...center }),
      b("review_list", { layout: "masonry", columns: 3, accentColor: a }),
      b("write_review", { bg: a, align: "center" }),
    ],
  },
  {
    id: "spotlight-slider",
    name: "Spotlight + Slider",
    description: "One featured review in large type, then a slider of more reviews and two buttons.",
    accent: "#7c3aed",
    build: (a) => [
      b("heading", { text: "What customers say", ...center }),
      b("testimonial", { style: "quote", align: "center", accentColor: a }),
      b("slider", { accentColor: a, autoplay: true }),
      b("button_group", { btn1Bg: a, btn2Color: a, btn2Border: a, align: "center" }),
    ],
  },
  {
    id: "stats-dashboard",
    name: "Stats Dashboard",
    description: "Headline numbers, the rating breakdown next to the summary, then reviews in two columns.",
    accent: "#2563eb",
    build: (a) => [
      b("heading", { text: "Reviews at a glance" }),
      b("stats_row", { accentColor: a }),
      b("two_col", {}, [
        [b("summary", { style: "large", accentColor: a })],
        [b("progress_bars", { accentColor: a, showPercent: true })],
      ]),
      b("review_list", { layout: "grid", columns: 2, accentColor: a }),
      b("write_review", { bg: a }),
    ],
  },
  {
    id: "bold-brand",
    name: "Bold Brand",
    description: "Large centred heading and rating, a trust badge, and cards with strong shadows.",
    accent: "#b91c1c",
    build: (a) => [
      b("heading", { text: "Loved by our customers", fontSize: 36, fontWeight: "800", ...center, color: a }),
      b("summary", { style: "large", accentColor: a, ...center }),
      b("trust_badge", { accentColor: a, align: "center" }),
      b("review_list", { layout: "grid", columns: 3, accentColor: a, cardShadow: "strong", cardRadius: 16 }),
      b("write_review", { bg: a, size: "large", fullWidth: true }),
    ],
  },
  {
    id: "sidebar-summary",
    name: "Sidebar Summary",
    description: "Rating, breakdown and the write button in a side column; reviews in the main column.",
    accent: "#9a3412",
    build: (a) => [
      b("heading", { text: "Customer Reviews" }),
      b("two_col", { colTemplate: "1fr 2fr", gap: 32 }, [
        [b("summary", { style: "large", accentColor: a }), b("progress_bars", { accentColor: a }), b("write_review", { bg: a, fullWidth: true })],
        [b("sort"), b("review_list", { layout: "list", columns: 1, accentColor: a })],
      ]),
    ],
  },
  {
    id: "search-filter",
    name: "Search & Filter",
    description: "For products with many reviews: search box, star filter and sort above compact review rows.",
    accent: "#4b5563",
    build: (a) => [
      b("heading", { text: "Customer Reviews" }),
      b("summary", { style: "compact", showBreakdown: true, accentColor: a }),
      b("search"),
      b("filter", { accentColor: a, style: "underline" }),
      b("sort", { style: "tabs" }),
      b("review_list", { layout: "compact", columns: 1, perPage: 12, accentColor: a }),
      b("write_review", { bg: a }),
    ],
  },
];

export const galleryTemplate = (id) => GALLERY.find((t) => t.id === id) || null;

// Block outline for the preview sketch: [{ type, columns? }].
export function outline(blocks) {
  return blocks.map((x) => (x.columns ? { type: x.type, columns: x.columns.map(outline) } : { type: x.type, layout: x.settings.layout, cols: x.settings.columns }));
}

// What the gallery page shows (no functions).
export function galleryCards() {
  return GALLERY.map((t) => ({ id: t.id, name: t.name, description: t.description, accent: t.accent, outline: outline(t.build(t.accent)) }));
}
