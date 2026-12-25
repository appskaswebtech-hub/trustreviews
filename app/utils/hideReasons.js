// Reasons a merchant can give when hiding a review (stored in Review.hideReason).
export const HIDE_REASONS = [
  { value: "fake",                    label: "Fake" },
  { value: "duplicate",                label: "Duplicated review" },
  { value: "spam",                     label: "Spam" },
  { value: "unrelated",                label: "Unrelated to the product" },
  { value: "legal",                    label: "Legal reasons" },
  { value: "inappropriate_language",   label: "Inappropriate language" },
  { value: "foreign_language",         label: "Foreign language" },
  { value: "private_info",             label: "Contains private information" },
  { value: "false_misleading",         label: "False or misleading" },
];
