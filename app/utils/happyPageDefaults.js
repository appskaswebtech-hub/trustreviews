// Default look of the Happy Customers Page widget (widgetKey "happy_page"):
// six columns of square, thin-bordered cards with dark stars, a light heading
// and no shadow. Used when the widget's settings row is created and for rows the
// merchant never saved, so every shop starts from the same layout.
export const HAPPY_PAGE_DEFAULTS = {
  columns: 6,
  maxReviews: 18,
  accentColor: "#1A1A1A",
  starColor: "#1A1A1A",
  textColor: "#1A1A1A",
  headingColor: "#1A1A1A",
  writeBtnColor: "#222222",
  borderColor: "#8A8A8A",
  cardBackground: "#FFFFFF",
  borderRadius: 2,
  showShadow: false,
  showDate: false,
  cardPadding: 12,
  cardGap: 12,
  reviewSize: 13,
  metaSize: 12,
  headingSize: 56,
};

// A row the merchant has not saved yet still carries the old generic defaults:
// created and last updated within the same second.
export function isUntouchedWidgetRow(row) {
  if (!row?.createdAt || !row?.updatedAt) return false;
  return Math.abs(new Date(row.updatedAt).getTime() - new Date(row.createdAt).getTime()) < 1500;
}
