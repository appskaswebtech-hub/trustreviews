// app/utils/proWidgets.js
//
// Widgets and widget designs that need the Advanced ("Pro") plan. Shared by the
// admin (badges, locked design options, save check) and the storefront API
// (/apps/review widget-defaults), so the list lives in one place.
// Stores without Advanced access (planGuard hasAdvancedAccess) can't save these,
// and the storefront hides them.

// Widget pages that are Pro as a whole.
export const PRO_WIDGET_KEYS = new Set(["insta_stories", "split_media_carousel"]);

// Designs that are Pro on any widget, including the block's
// "Widget Design Override" in the Theme Editor.
export const PRO_WIDGET_STYLES = new Set([
  // Instagram-style Stories: all six designs
  "insta_stories", "insta_reels", "insta_carousel", "insta_mosaic", "insta_phone", "insta_stack",
  // Photo + Review Slider
  "split_media",
]);
