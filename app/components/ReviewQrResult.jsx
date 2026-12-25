// One generated review QR code: the code, product name, link, and buttons
// to download, copy or remove it (Collect reviews page). `item` comes from
// the page's action; an item with `error` shows the problem instead.
const BORDER = "#E4E7EC";

export default function ReviewQrResult({ item, onDownloadPng, onDownloadSvg, onCopy, onRemove }) {
  return (
    <div
      style={{
        border: `1px solid ${BORDER}`, borderRadius: 14, padding: 16, background: "#fff",
        display: "flex", flexDirection: "column", alignItems: "center", gap: 10, minWidth: 0,
      }}
    >
      {item.error ? (
        <div style={{ width: 180, height: 180, display: "flex", alignItems: "center", justifyContent: "center", background: "#F7F7F7", borderRadius: 10, color: "#5C5F62", fontSize: 13, textAlign: "center", padding: 12, boxSizing: "border-box" }}>
          No QR code
        </div>
      ) : (
        <div
          aria-label={`QR code for reviewing ${item.title}`}
          role="img"
          style={{ width: 180, height: 180 }}
          // SVG generated on our server by the qrcode library from a URL we built
          dangerouslySetInnerHTML={{ __html: item.svg }}
        />
      )}
      <div style={{ fontSize: 15, fontWeight: 600, color: "#10224A", textAlign: "center", overflowWrap: "anywhere" }}>
        {item.title || "Unknown product"}
      </div>
      {item.url && (
        <code style={{ fontSize: 11, color: "#5C5F62", wordBreak: "break-all", textAlign: "center" }}>{item.url}</code>
      )}
      {item.error && <s-banner tone="critical">{item.error}</s-banner>}
      {item.warning && <s-banner tone="warning">{item.warning}</s-banner>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center", marginTop: "auto" }}>
        {!item.error && (
          <>
            <s-button onClick={onDownloadPng}>PNG</s-button>
            <s-button onClick={onDownloadSvg}>SVG</s-button>
            <s-button variant="tertiary" onClick={onCopy}>Copy link</s-button>
          </>
        )}
        <s-button variant="tertiary" tone="critical" onClick={onRemove} accessibilityLabel={`Remove ${item.title || "product"}`}>
          Remove
        </s-button>
      </div>
    </div>
  );
}
