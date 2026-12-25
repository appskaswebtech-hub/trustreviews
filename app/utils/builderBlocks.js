// Page Builder (My Custom Design) block types: labels, editor fields and
// default settings. Shared by the builder (app.customize.jsx) and the
// template gallery (app.template-gallery.jsx), which builds complete blocks
// from these defaults. Data only.

export const SPACING_DEF = { paddingT: 0, paddingR: 0, paddingB: 0, paddingL: 0, marginT: 0, marginR: 0, marginB: 24, marginL: 0 };
export const STYLE_DEF   = { bgColor: "", borderW: 0, borderColor: "#e4e4e4", borderStyle: "solid", radius: 0, shadow: "none", widthVal: 100, widthUnit: "%", minH: 0, alignSelf: "stretch" };
export const TYPO_DEF    = { fontFamily: "inherit", fontSize: 16, fontWeight: "400", lineHeight: 1.5, textAlign: "left", color: "#1a1a1a", letterSpacing: 0, textTransform: "none" };

// ── Block definitions ─────────────────────────────────────────────────────────
export const BLOCK_DEFS = {
  heading: {
    label: "Heading", icon: "Aa", group: "Layout", desc: "Section title text", hasTypo: true,
    defaults: { text: "Customer Reviews", level: "h2", ...TYPO_DEF, fontSize: 28, fontWeight: "800" },
    props: [
      { key: "text",  label: "Text",     type: "text" },
      { key: "level", label: "HTML Tag", type: "select", options: ["h1","h2","h3","h4","p"] },
    ],
  },
  paragraph: {
    label: "Paragraph", icon: "¶", group: "Layout", desc: "Body text block", hasTypo: true,
    defaults: { text: "Add your text here.", ...TYPO_DEF },
    props: [{ key: "text", label: "Text", type: "textarea" }],
  },
  divider: {
    label: "Divider", icon: "—", group: "Layout", desc: "Horizontal line or space",
    defaults: { type: "line", height: 1, lineColor: "#e4e4e4" },
    props: [
      { key: "type",      label: "Type",      type: "select", options: [{ value: "line", label: "Line" }, { value: "space", label: "Space Only" }] },
      { key: "height",    label: "Thickness", type: "range",  min: 1, max: 12, unit: "px" },
      { key: "lineColor", label: "Color",     type: "color" },
    ],
  },
  spacer: {
    label: "Spacer", icon: "↕", group: "Layout", desc: "Fixed empty vertical space",
    defaults: { size: 32 },
    props: [{ key: "size", label: "Height", type: "range", min: 8, max: 200, unit: "px" }],
  },
  two_col: {
    label: "2 Columns", icon: "⧩", group: "Layout", desc: "Two-column container", isContainer: true, colCount: 2,
    defaults: { colTemplate: "1fr 1fr", gap: 24, alignItems: "start" },
    props: [
      { key: "colTemplate", label: "Column Ratio", type: "select", options: [
        { value: "1fr 1fr", label: "50% / 50%" }, { value: "1fr 2fr", label: "33% / 67%" },
        { value: "2fr 1fr", label: "67% / 33%" }, { value: "1fr 3fr", label: "25% / 75%" }, { value: "3fr 1fr", label: "75% / 25%" },
      ]},
      { key: "gap",        label: "Column Gap",     type: "range",  min: 0, max: 80, unit: "px" },
      { key: "alignItems", label: "Vertical Align", type: "select", options: ["start","center","end","stretch"] },
    ],
  },
  three_col: {
    label: "3 Columns", icon: "⧫", group: "Layout", desc: "Three-column container", isContainer: true, colCount: 3,
    defaults: { colTemplate: "1fr 1fr 1fr", gap: 20, alignItems: "start" },
    props: [
      { key: "gap",        label: "Column Gap",     type: "range",  min: 0, max: 60, unit: "px" },
      { key: "alignItems", label: "Vertical Align", type: "select", options: ["start","center","end","stretch"] },
    ],
  },
  popup: {
    label: "Popup", icon: "▣", group: "Layout", desc: "Button that opens content in a dismissible overlay", isContainer: true, colCount: 1,
    defaults: {
      triggerText: "View Details", triggerBg: "#6B1A2C", triggerColor: "#ffffff", triggerRadius: 8, triggerSize: "medium",
      popupTitle: "", overlayWidth: 480, closeOnOutsideClick: true, showCloseButton: true,
    },
    props: [
      { key: "triggerText",  label: "Button Text",  type: "text" },
      { key: "triggerBg",    label: "Button Color",     type: "color" },
      { key: "triggerColor", label: "Button Text Color", type: "color" },
      { key: "triggerRadius", label: "Button Radius", type: "range", min: 0, max: 40, unit: "px" },
      { key: "triggerSize",  label: "Button Size",  type: "select", options: ["small","medium","large"] },
      { key: "popupTitle",   label: "Popup Title (optional)", type: "text" },
      { key: "overlayWidth", label: "Popup Width",  type: "range", min: 320, max: 900, unit: "px" },
      { key: "closeOnOutsideClick", label: "Close on Outside Click", type: "toggle" },
      { key: "showCloseButton",     label: "Show Close Button",     type: "toggle" },
    ],
  },
  summary: {
    label: "Rating Summary", icon: "★", group: "Reviews", desc: "Average rating + stars",
    defaults: { accentColor: "#6B1A2C", style: "compact", showTotal: true, showBreakdown: false, align: "left" },
    props: [
      { key: "accentColor",   label: "Star Color",     type: "color" },
      { key: "style",         label: "Style",          type: "select", options: [{ value: "compact", label: "Compact" }, { value: "large", label: "Large" }, { value: "minimal", label: "Minimal" }] },
      { key: "align",         label: "Alignment",      type: "select", options: [{ value: "left", label: "Left" }, { value: "center", label: "Center" }, { value: "right", label: "Right" }] },
      { key: "showTotal",     label: "Show Count",     type: "toggle" },
      { key: "showBreakdown", label: "Show Breakdown", type: "toggle" },
    ],
  },
  progress_bars: {
    label: "Progress Bars", icon: "▤", group: "Reviews", desc: "5-star rating breakdown bars",
    defaults: { accentColor: "#6B1A2C", trackColor: "#e4e4e4", barHeight: 8, barRadius: 4, showCount: true, showPercent: false },
    props: [
      { key: "accentColor", label: "Bar Color",    type: "color" },
      { key: "trackColor",  label: "Track Color",  type: "color" },
      { key: "barHeight",   label: "Bar Height",   type: "range", min: 4, max: 20, unit: "px" },
      { key: "barRadius",   label: "Bar Radius",   type: "range", min: 0, max: 10, unit: "px" },
      { key: "showCount",   label: "Show Count",   type: "toggle" },
      { key: "showPercent", label: "Show Percent", type: "toggle" },
    ],
  },
  stats_row: {
    label: "Stats Counter", icon: "#", group: "Reviews", desc: "Large stat numbers display",
    defaults: { accentColor: "#6B1A2C", statBg: "#f9fafb", statRadius: 12, layout: "row", showTotal: true, showAvg: true, showFiveStar: true },
    props: [
      { key: "accentColor",  label: "Accent Color",    type: "color" },
      { key: "statBg",       label: "Card Background", type: "color" },
      { key: "statRadius",   label: "Card Radius",     type: "range",  min: 0, max: 24, unit: "px" },
      { key: "layout",       label: "Layout",          type: "select", options: [{ value: "row", label: "Row" }, { value: "grid", label: "Grid" }] },
      { key: "showTotal",    label: "Total Reviews",   type: "toggle" },
      { key: "showAvg",      label: "Avg Rating",      type: "toggle" },
      { key: "showFiveStar", label: "5-Star %",        type: "toggle" },
    ],
  },
  review_list: {
    label: "Review Cards", icon: "☰", group: "Reviews", desc: "Grid / list of review cards",
    defaults: { layout: "grid", columns: 3, gap: 16, cardBg: "#ffffff", cardBorder: "#e4e4e4", cardRadius: 12, cardPadding: 18, cardMinHeight: 160, accentColor: "#6B1A2C", cardShadow: "soft", showAvatar: true, showDate: true, showHelpful: true, showMedia: true, showVerified: true, perPage: 9, elementOrder: ["meta","date","stars","title","comment","media","reply","helpful"], elementPositions: {} },
    props: [
      { key: "layout",      label: "Layout",          type: "select", options: [{ value: "grid", label: "Grid" }, { value: "list", label: "List" }, { value: "masonry", label: "Masonry" }, { value: "compact", label: "Compact" }] },
      { key: "columns",     label: "Columns",         type: "range",  min: 1, max: 4 },
      { key: "gap",         label: "Card Gap",        type: "range",  min: 4, max: 48,  unit: "px" },
      { key: "cardRadius",  label: "Card Radius",     type: "range",  min: 0, max: 28,  unit: "px" },
      { key: "cardPadding", label: "Card Padding",    type: "range",  min: 8, max: 48,  unit: "px" },
      { key: "cardBg",      label: "Card Background", type: "color" },
      { key: "cardBorder",  label: "Border Color",    type: "color" },
      { key: "accentColor", label: "Star Color",      type: "color" },
      { key: "cardShadow",  label: "Card Shadow",     type: "select", options: [{ value: "none", label: "None" }, { value: "soft", label: "Soft" }, { value: "medium", label: "Medium" }, { value: "strong", label: "Strong" }] },
      { key: "perPage",     label: "Per Page",        type: "range",  min: 3, max: 48 },
      { key: "showAvatar",  label: "Show Avatar",     type: "toggle" },
      { key: "showDate",    label: "Show Date",       type: "toggle" },
      { key: "showVerified",label: "Verified Badge",  type: "toggle" },
      { key: "showHelpful", label: "Helpful Button",  type: "toggle" },
      { key: "showMedia",   label: "Show Media",      type: "toggle" },
      { key: "elementPositions", label: "Card Layout (drag to position)", type: "freeform", items: [
        { value: "meta",    label: "Avatar + Name" },
        { value: "date",    label: "Review Date" },
        { value: "stars",   label: "Star Rating" },
        { value: "title",   label: "Review Title" },
        { value: "comment", label: "Review Text" },
        { value: "media",   label: "Photo/Video" },
        { value: "reply",   label: "Store Reply" },
        { value: "helpful", label: "Helpful Voting" },
      ] },
      { key: "cardMinHeight", label: "Card Min Height (free layout)", type: "range", min: 100, max: 400, unit: "px" },
    ],
  },
  slider: {
    label: "Review Slider", icon: "◀▶", group: "Reviews", desc: "Horizontal scrolling carousel",
    defaults: { accentColor: "#6B1A2C", cardBg: "#ffffff", cardRadius: 14, cardWidth: 320, gap: 20, showArrows: true, showDots: true, autoplay: false, autoplayDelay: 4 },
    props: [
      { key: "accentColor",   label: "Accent Color", type: "color" },
      { key: "cardBg",        label: "Card BG",      type: "color" },
      { key: "cardWidth",     label: "Card Width",   type: "range", min: 200, max: 500, unit: "px" },
      { key: "cardRadius",    label: "Card Radius",  type: "range", min: 0, max: 28,   unit: "px" },
      { key: "gap",           label: "Card Gap",     type: "range", min: 8, max: 48,   unit: "px" },
      { key: "showArrows",    label: "Show Arrows",  type: "toggle" },
      { key: "showDots",      label: "Show Dots",    type: "toggle" },
      { key: "autoplay",      label: "Autoplay",     type: "toggle" },
      { key: "autoplayDelay", label: "Delay (sec)",  type: "range", min: 2, max: 10 },
    ],
  },
  testimonial: {
    label: "Testimonial Spotlight", icon: "❝", group: "Reviews", desc: "Large featured single review",
    defaults: { accentColor: "#6B1A2C", cardBg: "#f9fafb", textColor: "#1a1a1a", style: "card", showQuote: true, quoteSize: 48, align: "left" },
    props: [
      { key: "accentColor", label: "Accent Color", type: "color" },
      { key: "cardBg",      label: "Background",   type: "color" },
      { key: "textColor",   label: "Text Color",   type: "color" },
      { key: "style",       label: "Style",        type: "select", options: [{ value: "card", label: "Card" }, { value: "quote", label: "Blockquote" }, { value: "minimal", label: "Minimal" }] },
      { key: "align",       label: "Text Alignment", type: "select", options: [{ value: "left", label: "Left" }, { value: "center", label: "Center" }, { value: "right", label: "Right" }] },
      { key: "showQuote",   label: "Quote Icon",   type: "toggle" },
      { key: "quoteSize",   label: "Quote Size",   type: "range", min: 24, max: 80, unit: "px" },
    ],
  },
  image: {
    label: "Image", icon: "▧", group: "Layout", desc: "A single image, uploaded or linked",
    defaults: { src: "", alt: "", objectFit: "cover", linkUrl: "" },
    props: [
      { key: "src",        label: "Image",              type: "image" },
      { key: "alt",        label: "Alt Text",           type: "text" },
      { key: "objectFit",  label: "Fit",                type: "select", options: ["cover","contain","fill"] },
      { key: "linkUrl",    label: "Link URL (optional)", type: "text" },
    ],
  },
  video: {
    label: "Video", icon: "▶", group: "Layout", desc: "A direct video file (mp4)",
    defaults: { src: "", aspectRatio: "16/9", autoplay: false, muted: true, loop: false },
    props: [
      { key: "src",         label: "Video URL (mp4)", type: "text" },
      { key: "aspectRatio", label: "Aspect Ratio",     type: "select", options: [
        { value: "16/9", label: "16:9" }, { value: "4/3", label: "4:3" },
        { value: "1/1",  label: "Square" }, { value: "9/16", label: "9:16 Vertical" },
      ]},
      { key: "autoplay", label: "Autoplay", type: "toggle" },
      { key: "muted",    label: "Muted",    type: "toggle" },
      { key: "loop",     label: "Loop",     type: "toggle" },
    ],
  },
  photo_grid: {
    label: "Photo Grid", icon: "⊞", group: "Reviews", desc: "Customer photo wall",
    defaults: { columns: 4, gap: 8, radius: 8, aspectRatio: "1/1", overlay: true },
    props: [
      { key: "columns",     label: "Columns",      type: "range",  min: 2, max: 8 },
      { key: "gap",         label: "Gap",          type: "range",  min: 0, max: 24, unit: "px" },
      { key: "radius",      label: "Radius",       type: "range",  min: 0, max: 24, unit: "px" },
      { key: "aspectRatio", label: "Aspect Ratio", type: "select", options: [{ value: "1/1", label: "Square (1:1)" }, { value: "4/3", label: "Landscape (4:3)" }, { value: "3/4", label: "Portrait (3:4)" }] },
      { key: "overlay",     label: "Hover Overlay",type: "toggle" },
    ],
  },
  filter: {
    label: "Rating Filter", icon: "▾", group: "Reviews", desc: "Filter by star rating",
    defaults: { accentColor: "#6B1A2C", style: "pill", showCounts: true, align: "left" },
    props: [
      { key: "accentColor", label: "Active Color", type: "color" },
      { key: "style",       label: "Style",        type: "select", options: [{ value: "pill", label: "Pill" }, { value: "square", label: "Square" }, { value: "underline", label: "Underline" }] },
      { key: "align",       label: "Alignment",    type: "select", options: [{ value: "left", label: "Left" }, { value: "center", label: "Center" }, { value: "right", label: "Right" }] },
      { key: "showCounts",  label: "Show Counts",  type: "toggle" },
    ],
  },
  sort: {
    label: "Sort Bar", icon: "↕", group: "Reviews", desc: "Sort dropdown",
    defaults: { defaultSort: "newest", style: "dropdown", align: "left" },
    props: [
      { key: "defaultSort", label: "Default Sort", type: "select", options: [{ value: "newest", label: "Newest" }, { value: "highest", label: "Highest Rated" }, { value: "helpful", label: "Most Helpful" }] },
      { key: "style",       label: "Style",        type: "select", options: [{ value: "dropdown", label: "Dropdown" }, { value: "tabs", label: "Tabs" }] },
      { key: "align",       label: "Alignment",    type: "select", options: [{ value: "left", label: "Left" }, { value: "center", label: "Center" }, { value: "right", label: "Right" }] },
    ],
  },
  search: {
    label: "Search Box", icon: "⌕", group: "Reviews", desc: "Full-text search input",
    defaults: { placeholder: "Search reviews...", shape: "pill", align: "left" },
    props: [
      { key: "placeholder", label: "Placeholder", type: "text" },
      { key: "shape",       label: "Shape",       type: "select", options: [{ value: "pill", label: "Pill" }, { value: "rounded", label: "Rounded" }, { value: "square", label: "Square" }] },
      { key: "align",       label: "Alignment",   type: "select", options: [{ value: "left", label: "Left" }, { value: "center", label: "Center" }, { value: "right", label: "Right" }] },
    ],
  },
  write_review: {
    label: "Write Review Button", icon: "✎", group: "Actions", desc: "Opens the review form",
    defaults: { text: "Write a Review", bg: "#6B1A2C", color: "#ffffff", radius: 8, size: "medium", align: "left", fullWidth: false, outline: false },
    props: [
      { key: "text",      label: "Button Text",   type: "text" },
      { key: "bg",        label: "BG Color",      type: "color" },
      { key: "color",     label: "Text Color",    type: "color" },
      { key: "radius",    label: "Radius",        type: "range",  min: 0, max: 40, unit: "px" },
      { key: "size",      label: "Size",          type: "select", options: [{ value: "small", label: "Small" }, { value: "medium", label: "Medium" }, { value: "large", label: "Large" }] },
      { key: "align",     label: "Alignment",     type: "select", options: [{ value: "left", label: "Left" }, { value: "center", label: "Center" }, { value: "right", label: "Right" }] },
      { key: "fullWidth", label: "Full Width",    type: "toggle" },
      { key: "outline",   label: "Outline Style", type: "toggle" },
    ],
  },
  button_group: {
    label: "Button Group", icon: "⬚", group: "Actions", desc: "Two CTA buttons side by side",
    defaults: { btn1Text: "Write a Review", btn1Bg: "#6B1A2C", btn1Color: "#fff", btn1Radius: 8, btn2Text: "See All Reviews", btn2Bg: "transparent", btn2Color: "#6B1A2C", btn2Border: "#6B1A2C", btn2Radius: 8, gap: 12, align: "left", direction: "row" },
    props: [
      { key: "btn1Text",   label: "Btn 1 Text",   type: "text" },
      { key: "btn1Bg",     label: "Btn 1 Color",  type: "color" },
      { key: "btn1Color",  label: "Btn 1 Text",   type: "color" },
      { key: "btn1Radius", label: "Btn 1 Radius", type: "range", min: 0, max: 40, unit: "px" },
      { key: "btn2Text",   label: "Btn 2 Text",   type: "text" },
      { key: "btn2Bg",     label: "Btn 2 BG",     type: "color" },
      { key: "btn2Color",  label: "Btn 2 Text",   type: "color" },
      { key: "btn2Border", label: "Btn 2 Border", type: "color" },
      { key: "btn2Radius", label: "Btn 2 Radius", type: "range", min: 0, max: 40, unit: "px" },
      { key: "gap",        label: "Gap",          type: "range",  min: 4, max: 40, unit: "px" },
      { key: "align",      label: "Alignment",    type: "select", options: [{ value: "left", label: "Left" }, { value: "center", label: "Center" }, { value: "right", label: "Right" }] },
      { key: "direction",  label: "Direction",    type: "select", options: [{ value: "row", label: "Horizontal" }, { value: "column", label: "Vertical" }] },
    ],
  },
  trust_badge: {
    label: "Trust Badge", icon: "✓", group: "Actions", desc: "Verified reviews badge",
    defaults: { text: "Verified Reviews", accentColor: "#6B1A2C", style: "pill", iconType: "check", align: "left" },
    props: [
      { key: "text",        label: "Badge Text", type: "text" },
      { key: "accentColor", label: "Color",      type: "color" },
      { key: "style",       label: "Style",      type: "select", options: [{ value: "pill", label: "Pill" }, { value: "inline", label: "Inline" }, { value: "card", label: "Card" }] },
      { key: "iconType",    label: "Icon",       type: "select", options: [{ value: "check", label: "✓ Check" }, { value: "shield", label: "◆ Shield" }, { value: "star", label: "★ Star" }] },
      { key: "align",       label: "Alignment",  type: "select", options: [{ value: "left", label: "Left" }, { value: "center", label: "Center" }, { value: "right", label: "Right" }] },
    ],
  },
};

let seq = 0;
const blockId = () => `t${Date.now().toString(36)}${(++seq).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

// A complete block like the builder's makeBlock, with some settings changed.
// children: for containers, one array of blocks per column.
export function buildBlock(type, settings = {}, children) {
  const def = BLOCK_DEFS[type];
  if (!def) throw new Error(`Unknown block type: ${type}`);
  const block = { id: blockId(), type, settings: { ...def.defaults, ...SPACING_DEF, ...STYLE_DEF, ...settings } };
  if (def.isContainer) block.columns = Array.from({ length: def.colCount }, (_, i) => (children && children[i]) || []);
  return block;
}
