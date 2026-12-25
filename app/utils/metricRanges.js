// Date ranges for the dashboard Overview and the Analytics page. Shared by
// server and browser code (keep it free of server-only imports).
export const RANGE_OPTIONS = [7, 30, 90];
// The Analytics page also offers a year (shown in weekly points).
export const ANALYTICS_RANGE_OPTIONS = [7, 30, 90, 365];

// Filters on the Analytics page (values in the URL).
export const ANALYTICS_FILTER_KEYS = ["product", "rating", "source", "media"];
