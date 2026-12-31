// app/components/SettingsLayout.jsx
// The app sidebar shows Home, Reviews, Collect reviews, Analytics and Settings. Every
// other page lives under Settings, with this left menu beside it. The pages
// keep their own URLs (/app/review-requests, /app/billing, ...), so nothing
// that links to them changes: app.jsx wraps them in this layout by path.
import { useLocation, useNavigate } from "react-router";

// standalone: listed in the menu, but the page opens full width on its own
// (not inside this layout), e.g. Collect reviews.
// exact: only the page itself sits in this layout, not its sub-pages
// (the widget pages under /app/widgets/... keep their own full-width page).
export const SETTINGS_SECTIONS = [
  {
    title: "Store",
    links: [{ to: "/app/widgets", label: "Widgets", exact: true }],
  },
  {
    title: "Review collection",
    links: [
      { to: "/app/collect-reviews", label: "Collect reviews", standalone: true },
      { to: "/app/review-requests", label: "Review requests" },
      { to: "/app/review-coupon", label: "Review coupon" },
    ],
  },
  {
    title: "Review management",
    links: [
      { to: "/app/review-groups", label: "Product groups" },
      { to: "/app/store-sync", label: "Store sync" },
    ],
  },
  {
    title: "Connections",
    links: [
      { to: "/app/integrations", label: "Integrations" },
      { to: "/app/custom-code", label: "Custom code" },
      { to: "/app/api-access", label: "API access" },
    ],
  },
  {
    title: "Account",
    links: [
      { to: "/app/billing", label: "Billing" },
      { to: "/app/more-apps", label: "More apps", promo: true },
    ],
  },
];

const clean = (path) => path.replace(/\/+$/, "") || "/app";

// The settings page a path belongs to, or null if it isn't a settings page.
export function settingsLinkFor(pathname) {
  const path = clean(pathname);
  for (const section of SETTINGS_SECTIONS) {
    for (const link of section.links) {
      if (link.standalone) continue;
      if (path === link.to || (!link.exact && path.startsWith(`${link.to}/`))) return link.to;
    }
  }
  return null;
}

export function isSettingsPath(pathname) {
  return clean(pathname) === "/app/settings" || settingsLinkFor(pathname) !== null;
}

// Polaris layout: "Settings" page heading, the menu on the left, the page on
// the right, the help link at the bottom. On a narrow screen the menu sits on top.
export function SettingsNav({ showPromos = false }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const current = settingsLinkFor(pathname);
  return (
    <s-section padding="none" accessibilityLabel="Settings menu">
      <s-box padding="small-200">
        {SETTINGS_SECTIONS.map((section) => {
          const links = section.links.filter((l) => !l.promo || showPromos);
          if (!links.length) return null;
          return (
            <s-box key={section.title} paddingBlockEnd="small-200">
              <s-box padding="small-300 small-200"><s-text color="subdued">{section.title}</s-text></s-box>
              {links.map((link) => (
                <s-clickable
                  key={link.to}
                  href={link.to}
                  padding="small-300 small-200"
                  borderRadius="base"
                  background={current === link.to ? "subdued" : "transparent"}
                  aria-current={current === link.to ? "page" : undefined}
                  onClick={(e) => { e.preventDefault(); navigate(link.to); }}
                >
                  <s-text type={current === link.to ? "strong" : "generic"}>{link.label}</s-text>
                </s-clickable>
              ))}
            </s-box>
          );
        })}
      </s-box>
    </s-section>
  );
}

export default function SettingsLayout({ showPromos, children }) {
  return (
    <s-page heading="Settings">
      <div className="tr-settings-layout">
        <nav aria-label="Settings" className="tr-settings-nav"><SettingsNav showPromos={showPromos} /></nav>
        <div className="tr-settings-main">
          <s-stack gap="base">
            {children}
            <s-stack direction="inline" alignItems="center" justifyContent="center" gap="small-300">
              <s-text color="subdued">Need help setting up?</s-text>
              <s-link href="/how-to-install-widgets" target="_blank">How to install widgets</s-link>
            </s-stack>
          </s-stack>
        </div>
      </div>
      <style>{`
        .tr-settings-layout { display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-start; }
        .tr-settings-nav { flex: 0 0 220px; position: sticky; top: 16px; }
        .tr-settings-main { flex: 1 1 440px; min-width: 0; }
        @media (max-width: 760px) { .tr-settings-nav { flex: 1 1 100%; position: static; } }
      `}</style>
    </s-page>
  );
}
