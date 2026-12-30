// The storefront widget catalog shown on the app Widgets page (app/routes/app.widgets.jsx)
// and in the public install guide (app/routes/how-to-install-widgets). Keep one list so
// names, order and images stay identical in both places.

// purpose = what the widget does on the storefront, shown as a label on each
// card (see PURPOSES): "write" also lets customers write a review, "show" only
// displays reviews, "stars" is a rating/count badge, "qa" is questions & answers.
export const PURPOSES = {
  write: { label: "Shows reviews + Write a review", color: "#1f7a4d", bg: "#e7f4ec" },
  show:  { label: "Shows reviews only",             color: "#4C6FFF", bg: "#eaf0ff" },
  stars: { label: "Stars & review count only",      color: "#b45309", bg: "#fef3c7" },
  qa:    { label: "Questions & answers",            color: "#7c3aed", bg: "#f3e8ff" },
};

// Theme Editor template to open when installing a block — must be one the block
// is enabled on (see `enabled_on` in extensions/product-review/blocks/*.liquid).
const BLOCK_TEMPLATES = { "homepage-reviews": "index", "social-videos": "index", "instagram-feed": "index", "instagram-stories": "index" };
// Widgets that need the Advanced plan as a whole (badge "PRO"). The widgets
// gallery locks them for stores without Advanced access; their own pages and
// the storefront already enforce the plan (proWidgets.js, google-reviews).
export function isAdvancedWidget(widget) {
  return widget?.badge === "PRO";
}

export function editorTemplateFor(blockHandle) {
  return BLOCK_TEMPLATES[blockHandle] || "product";
}
// A catalog entry can name its own template (e.g. a widget that shares the
// Reviews Showcase block but belongs on a page of its own).
export function editorTemplateForWidget(widget) {
  return widget.template || editorTemplateFor(widget.blockHandle);
}

// Where the deep link drops the block: small product badges go into the product
// info section (they then move themselves under the title / buy buttons — see
// snippets/block-position.liquid); full-width widgets get their own Apps section.
const BLOCK_TARGETS = {
  "inline-rating": "mainSection",
  "star_rating": "mainSection",
  "verified-counter": "mainSection",
  "trust-medals": "mainSection",
  "ai-summary": "mainSection",
};
export function editorTargetFor(blockHandle) {
  return BLOCK_TARGETS[blockHandle] || "newAppsSection";
}

// blockHandle = the theme app extension block's .liquid filename. Each widget has
// its own block so "Add to theme" adds a block named after it; only
// review_widget, popup_reviews, floating_reviews_tab and quote_cards_slider use the shared
// "Reviews Showcase" block (reviews-widget), because an extension can hold at
// most 30 blocks. For those, the app records the "Add" click first so the new
// block picks that widget (see api.review.jsx resolveAutoWidgetKey).
// embedHandle = same, for an app embed (blocks/*.liquid with target "body") (without extension),
// used to build the "addAppBlockId" deep link into the Theme Editor.
export const WIDGETS = [
  {
    key: "review_wall",
    purpose: "show",
    title: "All Reviews Page",
    image: "/images/Review%20Wall%20Page.png",
    description: "A full dedicated page showing all your store reviews in a searchable, filterable grid. Great for SEO — auto-injects AggregateRating schema for Google star snippets.",
    href: "/app/widgets/review-wall",
    blockHandle: "review-wall",
    bg: "linear-gradient(135deg,#fce7f3,#f9a8d4)",
    badge: "NEW",
  },
  {
    key: "happy_page",
    purpose: "show",
    title: "Happy Customers Page",
    image: "/images/Happy%20Customers%20Page.png",
    description: "A full page of every store review: rating breakdown, sort, photo cards that link to the reviewed product, and Show more.",
    href: "/app/widgets/happy_page",
    blockHandle: "reviews-widget",
    template: "page",
    bg: "linear-gradient(135deg,#e8f5e0,#c9e7b5)",
    badge: "NEW",
  },
  {
    key: "homepage_reviews",
    purpose: "show",
    title: "Homepage Reviews",
    image: "/images/Homepage%20Reviews.png",
    description: "Full-page review showcase for your home page — 5 layouts: Summary Carousel, Grid, Masonry, Spotlight, Ticker. Colors and fonts managed from the app.",
    href: "/app/widgets/homepage_reviews",
    blockHandle: "homepage-reviews",
    bg: "linear-gradient(135deg,#fef3c7,#fde68a)",
    badge: "NEW",
    // 8 of its layouts need the Advanced plan (homepageReviewLayouts.js).
    proLabel: "ADVANCED LAYOUTS",
  },
  {
    key: "custom_template",
    purpose: "show",
    title: "My Custom Design",
    image: "/images/Custom%20Template.png",
    description: "Use your own design from the Customize page — layout, colors, cards and fonts all driven by your active template.",
    href: "/app/customize",
    blockHandle: "custom-template",
    bg: "linear-gradient(135deg,#ede9fe,#c4b5fd)",
    badge: "NEW",
    // The Page Builder (Custom Template Builder) needs the Advanced plan.
    proLabel: "ADVANCED BUILDER",
  },
  {
    key: "review_widget",
    purpose: "show",
    title: "Product Reviews (display only)",
    image: "/images/Review%20Widget.png",
    description: "Show your product reviews on product pages in a styled grid. Display only — pair it with \"Write a Review Form\" so customers can leave reviews.",
    href: "/app/widgets/review_widget",
    blockHandle: "reviews-widget",
    bg: "linear-gradient(135deg,#dff5e1,#bfe9c6)",
  },
  {
    key: "inline_rating",
    purpose: "stars",
    title: "Star Rating Text",
    image: "/images/Inline%20Star%20Rating.png",
    description: "A compact ★★★★★ 4.6 out of 5 based on 1,634 reviews badge — embed anywhere via a single div snippet.",
    href: "/app/widgets/inline_rating",
    blockHandle: "inline-rating",
    bg: "linear-gradient(135deg,#fffbe6,#fef08a)",
  },
  {
    key: "star_rating_badge",
    purpose: "stars",
    title: "Product Page Star Rating",
    image: "/images/Star%20Rating%20Badge.png",
    description: "Show off your product ratings and review count with a compact badge.",
    href: "/app/custom-code?tab=settings",
    blockHandle: "star_rating",
    bg: "linear-gradient(135deg,#d9ecff,#bcd9f9)",
  },
  {
    key: "reviews_summary",
    purpose: "write",
    title: "Summary + Write a Review",
    image: "/images/Reviews%20Summary.png",
    description: "Rating breakdown, review list with sort and pagination, trust badges and a Write a Review button — everything in one block.",
    href: "/app/widgets/reviews-summary",
    blockHandle: "reviews-summary",
    bg: "linear-gradient(135deg,#ede9fe,#ddd6fe)",
  },
  {
    key: "write_review",
    purpose: "write",
    title: "Reviews + Write a Review",
    image: "/images/Write%20a%20Review.png",
    description: "Shows your product's reviews on the product page, with a Write a Review button so customers can leave their own.",
    href: "/app/widgets/write-review",
    blockHandle: "review",
    bg: "linear-gradient(135deg,#e8f5d0,#cfe8a8)",
  },
  {
    key: "review_list",
    purpose: "write",
    title: "Reviews List Style",
    image: "/images/Review%20List%20Design.png",
    description: "Style the review list shown under the Write a Review button — layout, cards and reviews per page. Same \"Reviews + Write a Review\" block as the form.",
    href: "/app/widgets/review-list",
    blockHandle: "review",
    bg: "linear-gradient(135deg,#fde8e8,#f7c2c2)",
  },
  {
    key: "cards_carousel",
    purpose: "show",
    title: "Review Cards Slider",
    image: "/images/Cards%20Carousel.png",
    description: "Bring your best reviews to life in an eye-catching carousel.",
    href: "/app/widgets/cards_carousel",
    blockHandle: "showcase-cards-carousel",
    bg: "linear-gradient(135deg,#ffe9d6,#ffd2ac)",
  },
  {
    key: "testimonial_carousel",
    purpose: "show",
    title: "Testimonials Slider",
    image: "/images/Testimonial%20Carousel.png",
    description: "Showcase your best testimonials beautifully so visitors notice them.",
    href: "/app/widgets/testimonial_carousel",
    blockHandle: "showcase-testimonial-carousel",
    bg: "linear-gradient(135deg,#e3e0ff,#c7c1ff)",
  },
  {
    key: "videos_carousel",
    purpose: "show",
    title: "Photo & Video Slider",
    image: "/images/Videos%20Carousel.png",
    description: "Bring reviews to life with a wall of customer photos and videos.",
    href: "/app/widgets/videos_carousel",
    blockHandle: "showcase-videos-carousel",
    bg: "linear-gradient(135deg,#ffe0ec,#ffc2d6)",
  },
  {
    key: "popup_reviews",
    purpose: "show",
    title: "Review Pop-ups",
    image: "/images/Pop-up%20Reviews.png",
    description: "Perfect timing is everything. Showcase your best reviews exactly when shoppers need that little push.",
    href: "/app/widgets/popup_reviews",
    blockHandle: "reviews-widget",
    bg: "linear-gradient(135deg,#d6f5f0,#aee8de)",
  },
  {
    key: "ai_reviews_summary",
    purpose: "show",
    title: "AI Review Summary",
    image: "/images/AI%20Reviews%20Summary.png",
    description: "Showcase an AI generated summary of your store's reviews to build instant trust.",
    href: "/app/widgets/ai-summary",
    blockHandle: "ai-summary",
    bg: "linear-gradient(135deg,#e0f0ff,#bcdcff)",
  },
  {
    key: "single_review",
    purpose: "show",
    title: "One Review at a Time",
    image: "/images/Single%20Review.png",
    description: "Show one review at a time with simple next/previous paging — clean and focused.",
    href: "/app/widgets/single_review",
    blockHandle: "showcase-single-review",
    bg: "linear-gradient(135deg,#fef0e6,#fcd9b8)",
  },
  {
    key: "summary_list",
    purpose: "show",
    title: "Rating Summary + List",
    image: "/images/summary-list.png",
    description: "Rating breakdown panel beside a full review list — position the summary left, right, top, or bottom.",
    href: "/app/widgets/summary_list",
    blockHandle: "showcase-summary-list",
    bg: "linear-gradient(135deg,#e8fef0,#b8f5ce)",
  },
  {
    key: "classic_list",
    purpose: "show",
    title: "Simple Reviews List",
    image: "/images/Classic%20Reviews%20List.png",
    description: "Clean paginated list with sort dropdown — the most readable layout for long, detailed reviews.",
    href: "/app/widgets/classic_list",
    blockHandle: "showcase-classic-list",
    bg: "linear-gradient(135deg,#e3f4ff,#b8def7)",
  },
  {
    key: "review_snippets",
    purpose: "show",
    title: "Review Highlights",
    image: "/images/Review%20Snippets.png",
    description: "Boost conversions by showing your best review snippets, giving shoppers instant social proof.",
    href: "/app/widgets/review_snippets",
    blockHandle: "showcase-review-snippets",
    bg: "linear-gradient(135deg,#fff3d6,#ffe3a3)",
  },
  {
    key: "questions_answers",
    purpose: "qa",
    title: "Questions & Answers",
    image: "/images/questions-answers.png",
    description: "Let shoppers ask questions and get answers right on your product pages.",
    href: "/app/widgets/qa",
    blockHandle: "qa",
    bg: "linear-gradient(135deg,#d6e9ff,#aecdf5)",
  },
  {
    key: "happy_customers",
    purpose: "show",
    title: "Customer Photos Wall",
    image: "/images/Happy%20Customers%20widget.png",
    description: "Bring reviews to life with a wall of happy, smiling customers.",
    href: "/app/widgets/happy_customers",
    blockHandle: "showcase-happy-customers",
    bg: "linear-gradient(135deg,#dff0e3,#b9dec0)",
  },
  {
    key: "reviews_grid",
    purpose: "show",
    title: "Reviews Grid",
    image: "/images/Reviews%20Grid.png",
    description: "Display your reviews in a clean, scannable grid layout.",
    href: "/app/widgets/reviews_grid",
    blockHandle: "showcase-reviews-grid",
    bg: "linear-gradient(135deg,#102a43,#1c3f5f)",
    iconColor: "#fff",
  },
  {
    key: "insta_stories",
    purpose: "show",
    title: "Instagram-style Stories",
    image: "/images/Insta%20Stories.png",
    description: "Instagram-style photo & video reviews in six designs: Stories tray, Reels feed, Reels Carousel, Social Mix collage, Phone Showcase and Swipe Deck. Switch designs in Widget Design.",
    href: "/app/widgets/insta_stories",
    blockHandle: "showcase-insta-stories",
    bg: "linear-gradient(135deg,#feda75,#d62976,#4f5bd5)",
    badge: "PRO", // Advanced plan: see utils/proWidgets.js
  },
  {
    key: "hero_quote_carousel",
    purpose: "show",
    title: "Big Quote Slider",
    image: "/images/Hero%20Quote%20Carousel.png",
    description: "Full-bleed crossfading slides with a review's photo as the backdrop and a large centered quote overlay — a magazine-style hero look.",
    href: "/app/widgets/hero_quote_carousel",
    blockHandle: "showcase-hero-quote-carousel",
    bg: "linear-gradient(135deg,#1a1a2e,#6B1A2C)",
    iconColor: "#fff",
    badge: "NEW",
  },
  {
    key: "coverflow_carousel",
    purpose: "show",
    title: "3D Cards Slider",
    image: "/images/Coverflow%20Carousel.png",
    description: "The active review sits centered at full size while neighboring cards peek in at reduced scale on either side — tap a side card to jump to it.",
    href: "/app/widgets/coverflow_carousel",
    blockHandle: "showcase-coverflow-carousel",
    bg: "linear-gradient(135deg,#e0d4fc,#b8a1f0)",
    badge: "NEW",
  },
  {
    key: "quote_cards_slider",
    purpose: "show",
    title: "Customer Quotes Slider",
    image: "/images/Customer%20Quotes%20Slider.svg",
    description: "A bold heading with a small line above it, then quote cards with stars, the customer's initial and a Verified Buyer tag, with arrows on both sides.",
    href: "/app/widgets/quote_cards_slider",
    blockHandle: "reviews-widget",
    bg: "linear-gradient(135deg,#f2f0e6,#e2dccb)",
    badge: "NEW",
  },
  {
    key: "split_media_carousel",
    purpose: "show",
    title: "Photo + Review Slider",
    image: "/images/Split%20Media%20Carousel.png",
    description: "Photo or video on one side, the review text on the other — one review per slide, premium testimonial-section styling.",
    href: "/app/widgets/split_media_carousel",
    blockHandle: "showcase-split-media-carousel",
    bg: "linear-gradient(135deg,#d6e9ff,#8fb8f0)",
    badge: "PRO", // Advanced plan: see utils/proWidgets.js
  },
  {
    key: "floating_reviews_tab",
    purpose: "show",
    title: "Side Reviews Tab",
    image: "/images/Floating%20Reviews%20Tab.png",
    description: "Access all your reviews through a floating tab at the side of the page.",
    href: "/app/widgets/floating_reviews_tab",
    blockHandle: "reviews-widget",
    bg: "linear-gradient(135deg,#dbe9ff,#aac4f0)",
  },
  {
    key: "trust_medals",
    purpose: "stars",
    title: "Trust Badge",
    image: "/images/Trust%20Medals.png",
    description: "Display a trust badge with your rating, review count, and a verified ribbon.",
    href: "/app/widgets/trust_medals",
    blockHandle: "trust-medals",
    bg: "linear-gradient(135deg,#e6f4ea,#bfe3cb)",
  },
  {
    key: "verified_counter",
    purpose: "stars",
    title: "Verified Reviews Count",
    image: "/images/Verified%20Reviews%20Counter.png",
    description: "Display the number of verified reviews a product has received.",
    href: "/app/widgets/verified_counter",
    blockHandle: "verified-counter",
    bg: "linear-gradient(135deg,#d8f3e0,#a8e0bb)",
  },
  {
    key: "all_reviews_counter",
    purpose: "stars",
    title: "Store Rating & Count",
    image: "/images/All%20Reviews%20Counter.png",
    description: "Show the total number of reviews you've received and their average rating.",
    href: "/app/widgets/all_reviews_counter",
    blockHandle: "all-reviews-counter",
    bg: "linear-gradient(135deg,#fdeacb,#f8d59a)",
  },
  {
    key: "collection_ratings",
    purpose: "stars",
    title: "Collection Star Ratings",
    description: "Star ratings under the product name on every product card — collection pages, featured collection and featured product on the home page, search results and related products.",
    href: "/app/widgets",
    // An app embed, not a block: switched on once in Theme Editor → App embeds,
    // where its colors, size, text and on/off per page type are set.
    embedHandle: "collection-ratings",
    image: "/images/Collection%20Star%20Ratings.png",
    bg: "linear-gradient(135deg,#fff4d6,#fde3a1)",
    badge: "NEW",
  },
  {
    key: "instagram_shopping",
    purpose: "show",
    title: "Instagram & Facebook Videos",
    image: "/images/UCC%20Instagram%20Shopping.png",
    description: "Connect Instagram and Facebook and show your reels and videos on the storefront as a swipeable carousel or grid.",
    href: "/app/widgets/instagram-shopping",
    blockHandle: "social-videos",
    bg: "linear-gradient(135deg,#fce4ec,#f3b8cf)",
  },
  {
    key: "instagram_feed",
    purpose: "show",
    title: "Instagram Feed",
    image: "/images/UCC%20Instagram%20Shopping.png",
    description: "Show your latest Instagram posts, reels and carousels as a grid or swipeable carousel, with a Follow button.",
    href: "/app/widgets/instagram-shopping",
    blockHandle: "instagram-feed",
    bg: "linear-gradient(135deg,#fce4ec,#f3b8cf)",
    badge: "NEW",
  },
  {
    key: "instagram_stories",
    purpose: "show",
    title: "Instagram Stories",
    image: "/images/UCC%20Instagram%20Shopping.png",
    description: "Show your live Instagram stories as a story circle that opens a full-screen viewer.",
    href: "/app/widgets/instagram-shopping",
    blockHandle: "instagram-stories",
    bg: "linear-gradient(135deg,#fce4ec,#f3b8cf)",
    badge: "NEW",
  },
  {
    key: "google_reviews",
    purpose: "show",
    title: "Google Reviews",
    image: "/images/Google%20Reviews.png",
    description: "Pull your store's own Google rating and reviews onto the storefront — 15 designs, from a minimal badge to a full testimonial wall.",
    href: "/app/widgets/google-reviews",
    blockHandle: "google-reviews",
    bg: "linear-gradient(135deg,#e8f0fe,#c2d9fc)",
    badge: "PRO",
  },
  {
    key: "customer_accounts",
    purpose: "write",
    title: "Order Page Reviews",
    image: "/images/Customer%20accounts%20widgets.png",
    description: "Let customers write and view reviews, and see rewards directly on the order confirmation page.",
    href: "/app/widgets/customer-accounts",
    bg: "linear-gradient(135deg,#e8e8f0,#c5c5da)",
  },
];
