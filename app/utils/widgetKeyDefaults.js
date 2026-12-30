// Default design for each showcase widget (blocks/showcase-*.liquid and the
// "Reviews Showcase" block). Used by the widget's page in the app and by the
// storefront (api.review widget-defaults) when the shop has not saved the
// widget yet, so a newly added block shows its own design, not the generic grid.
export const KEY_DEFAULTS = {
  review_widget:         { label: "Review Widget",         defaultStyle: "dark_grid",       contentFilter: "all",   blockHandle: "reviews-widget" },
  cards_carousel:        { label: "Cards Carousel",        defaultStyle: "trl_slider",          contentFilter: "all",   blockHandle: "showcase-cards-carousel" },
  single_review:         { label: "Single Review",         defaultStyle: "trl_single",          contentFilter: "all",   blockHandle: "showcase-single-review", columns: 1 },
  testimonial_carousel:  { label: "Testimonial Carousel",  defaultStyle: "editorial",       contentFilter: "all",   blockHandle: "showcase-testimonial-carousel" },
  videos_carousel:       { label: "Videos Carousel",       defaultStyle: "scroll_strip",    contentFilter: "video", blockHandle: "showcase-videos-carousel" },
  popup_reviews:         { label: "Pop-up Reviews",        defaultStyle: "trl_popup",           contentFilter: "all",   blockHandle: "reviews-widget", popupEnabled: true },
  reviews_grid:          { label: "Reviews Grid",          defaultStyle: "trl_grid",    contentFilter: "all",   blockHandle: "showcase-reviews-grid" },
  happy_customers:       { label: "Happy Customers widget",defaultStyle: "badge_strip",     contentFilter: "photo", blockHandle: "showcase-happy-customers" },
  review_snippets:       { label: "Review Snippets",       defaultStyle: "trl_highlights", contentFilter: "all",   blockHandle: "showcase-review-snippets" },
  summary_list:          { label: "Summary + List",         defaultStyle: "trl_summary_list",    contentFilter: "all",   blockHandle: "showcase-summary-list" },
  classic_list:          { label: "Classic Reviews List",  defaultStyle: "trl_list",    contentFilter: "all",   blockHandle: "showcase-classic-list" },
  happy_page:            { label: "Happy Customers Page",  defaultStyle: "happy_page",      contentFilter: "all",   blockHandle: "reviews-widget", template: "page" },
  floating_reviews_tab:  { label: "Floating Reviews Tab",  defaultStyle: "trl_side_tab",    contentFilter: "all",   blockHandle: "reviews-widget" },
  insta_stories:         { label: "Insta Stories",         defaultStyle: "insta_stories",   contentFilter: "all",   blockHandle: "showcase-insta-stories" },
  hero_quote_carousel:   { label: "Hero Quote Carousel",   defaultStyle: "trl_big_quote",      contentFilter: "all",   blockHandle: "showcase-hero-quote-carousel" },
  coverflow_carousel:    { label: "Coverflow Carousel",    defaultStyle: "trl_cards_3d",       contentFilter: "all",   blockHandle: "showcase-coverflow-carousel" },
  quote_cards_slider:    { label: "Customer Quotes Slider", defaultStyle: "trl_quote_cards",   contentFilter: "all",   blockHandle: "showcase-quote-cards",
    look: { backgroundColor: "#F2F0E6", cardBackground: "#FFFFFF", textColor: "#0D1726", headingColor: "#020812", accentColor: "#000000", starColor: "#E0A100", borderColor: "#E4E1D6", mutedTextColor: "#5C5C5C", borderRadius: 2, columns: 3, paddingTop: 64, paddingBottom: 64 } },
  split_media_carousel:  { label: "Split Media Carousel",  defaultStyle: "split_media",     contentFilter: "all",   blockHandle: "showcase-split-media-carousel" },
  trust_medals:          { label: "Trust Badge",           defaultStyle: "trust_medals",    contentFilter: "all",   blockHandle: "trust-medals" },
  verified_counter:      { label: "Verified Reviews Count", defaultStyle: "verified_counter", contentFilter: "all", blockHandle: "verified-counter" },
  all_reviews_counter:   { label: "Store Rating & Count",   defaultStyle: "all_reviews_counter", contentFilter: "all", blockHandle: "all-reviews-counter" },
};

export function defaultsFor(key) {
  return KEY_DEFAULTS[key] || { label: "Widget", defaultStyle: "dark_grid", contentFilter: "all", blockHandle: "reviews-widget" };
}

// Settings a shop gets for a widget it never saved (storefront + first visit
// to the widget's page in the app).
export function unsavedWidgetSettings(key) {
  const d = KEY_DEFAULTS[key];
  if (!d) return null;
  return {
    defaultStyle: d.defaultStyle,
    contentFilter: d.contentFilter,
    ...(d.columns ? { columns: d.columns } : {}),
    ...(d.maxReviews ? { maxReviews: d.maxReviews } : {}),
    ...(d.popupEnabled ? { popupEnabled: true } : {}),
    ...(d.look || {}),
  };
}
