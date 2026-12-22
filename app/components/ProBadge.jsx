// app/components/ProBadge.jsx
//
// Small "★ ADVANCED" pill shown next to every feature that needs the Advanced plan
// (page titles, tabs, widget cards), so merchants can see at a glance which
// features are Advanced-only. Shown on every plan: it labels the feature, not a lock.
// Colours match the widget-card badge (#8A5A00 on #FEF3DC, 5.3:1 contrast).

export default function ProBadge({ size = "md", label = "ADVANCED", style }) {
  const small = size === "sm";
  return (
    <span
      className="tr-pro-badge"
      title="Advanced plan feature"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 3,
        verticalAlign: "middle",
        marginLeft: 8,
        padding: small ? "1px 6px" : "2px 8px",
        borderRadius: 999,
        border: "1px solid #EEDCA9",
        background: "#FEF3DC",
        color: "#8A5A00",
        fontSize: small ? 10 : 11,
        fontWeight: 700,
        letterSpacing: ".05em",
        lineHeight: 1.5,
        whiteSpace: "nowrap",
        flexShrink: 0,
        ...style,
      }}
    >
      <span aria-hidden="true">★</span>{label}
    </span>
  );
}
