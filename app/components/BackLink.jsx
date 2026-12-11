// Back button to the parent page, shown at the top of every app sub-page
// (Built for Shopify 4.1.1: "a sub-page must offer a back button to the
// parent page"). Border and icon meet the 3:1 contrast for non-text elements.
import { Link } from "react-router";

export default function BackLink({ to, label = "Back", style }) {
  return (
    <Link
      to={to}
      aria-label={label}
      title={label}
      className="tr-back-link"
      style={{
        width: 36, height: 36, borderRadius: 10, flexShrink: 0,
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        background: "#FFFFFF", border: "1px solid #8A8A8A", color: "#303030",
        textDecoration: "none", boxSizing: "border-box", ...style,
      }}
    >
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none">
        <path d="M12.5 4.5L7 10l5.5 5.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </Link>
  );
}
