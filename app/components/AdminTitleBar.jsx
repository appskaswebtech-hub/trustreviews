// Shopify admin title bar (App Bridge <ui-title-bar>) for every app page.
// On a sub-page it adds a breadcrumb back to the parent page, which Shopify
// draws as the back arrow in the admin header (Built for Shopify 4.1.1: "a
// sub-page must offer a back button to the parent page"). It lives in the
// admin chrome, outside the app iframe, so the page's own design is untouched.
import { useLocation, useNavigate } from "react-router";
import { TitleBar } from "@shopify/app-bridge-react";
import { WIDGETS } from "../utils/widgetCatalog";
import { PROVIDER_META } from "../utils/providers";

const HOME = { to: "/app", label: "Home" };
const WIDGETS_PAGE = { to: "/app/widgets", label: "Widgets" };
const INTEGRATIONS = { to: "/app/integrations", label: "Integrations" };

// Top-level pages (in the app nav): title only, no back arrow.
const TOP_LEVEL = {
  "/app": "Home",
  "/app/reviews": "Reviews",
  "/app/analytics": "Analytics",
  "/app/widgets": "Widgets",
  "/app/collect-reviews": "Collect reviews",
  "/app/review-requests": "Review requests",
  "/app/store-sync": "Store sync",
  "/app/review-groups": "Product Groups",
  "/app/review-coupon": "Review Coupon",
  "/app/integrations": "Integrations",
  "/app/custom-code": "Custom Code",
  "/app/api-access": "API Access",
  "/app/billing": "Billing",
};

const titleCase = (slug) =>
  slug.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

// { title, parent } for a pathname; parent is null on top-level pages.
export function titleBarFor(pathname) {
  const path = pathname.replace(/\/+$/, "") || "/app";
  if (TOP_LEVEL[path]) return { title: TOP_LEVEL[path], parent: null };

  if (path === "/app/widgets/qa-manage") {
    return { title: "Manage Questions", parent: { to: "/app/widgets/qa", label: "Questions & Answers" } };
  }
  if (path.startsWith("/app/widgets/")) {
    const widget = WIDGETS.find((w) => w.href === path);
    const slug = path.slice("/app/widgets/".length);
    return { title: widget?.title || titleCase(slug), parent: WIDGETS_PAGE };
  }
  if (path === "/app/customize") return { title: "My Custom Design", parent: WIDGETS_PAGE };
  if (path === "/app/template-gallery") return { title: "Template gallery", parent: { to: "/app/customize", label: "My Custom Design" } };
  if (path.startsWith("/app/customize/")) {
    return { title: "Edit template", parent: { to: "/app/customize", label: "My Custom Design" } };
  }
  if (path.startsWith("/app/integrations/")) {
    const provider = path.slice("/app/integrations/".length);
    return { title: PROVIDER_META[provider]?.label || titleCase(provider), parent: INTEGRATIONS };
  }
  if (path === "/app/more-apps") return { title: "More apps", parent: HOME };
  if (path.startsWith("/app/reviews/")) return { title: "Review details", parent: { to: "/app/reviews", label: "Reviews" } };
  return { title: titleCase(path.split("/").pop() || "Trust Reviews"), parent: HOME };
}

export default function AdminTitleBar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { title, parent } = titleBarFor(pathname);

  return (
    <TitleBar title={title}>
      {parent && (
        <button variant="breadcrumb" onClick={() => navigate(parent.to)}>
          {parent.label}
        </button>
      )}
    </TitleBar>
  );
}
