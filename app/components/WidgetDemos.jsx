// Admin-only demo previews for widgets whose settings live in the Theme Editor
// (Review Wall, Reviews Summary). They mirror the storefront markup/CSS in
// extensions/product-review/assets/review-wall.* and reviews-summary.* but run
// on sample reviews, so a merchant with no reviews yet still sees the widget.

import { useMemo, useState } from "react";

// Fixed date strings (not Date objects) so server and client render the same text.
export const DEMO_REVIEWS = [
  { id: 1, customer: "Emily R.", rating: 5, title: "Perfect winter sweater", comment: "Thick enough to keep me warm but still breathable indoors. I get compliments every time I wear it.", date: "Nov 28, 2026", verified: true, media: "photo", tile: "linear-gradient(160deg,#f6d365,#fda085)" },
  { id: 2, customer: "James K.", rating: 4, title: "Great quality", comment: "Really nice material and stitching. Slightly large, but overall very happy with the purchase.", date: "Nov 21, 2026", verified: true },
  { id: 3, customer: "Sofia M.", rating: 5, title: "Will buy again", comment: "Exactly as pictured, fast shipping, and the colour is even better in person.", date: "Nov 17, 2026", verified: true, media: "video", tile: "linear-gradient(160deg,#a1c4fd,#c2e9fb)", reply: "Thank you Sofia! We're so glad you love the colour." },
  { id: 4, customer: "Daniel P.", rating: 3, title: "Good but runs small", comment: "Nice design, but I'd recommend sizing up one size.", date: "Nov 9, 2026", verified: false },
  { id: 5, customer: "Nina T.", rating: 5, title: "Great for travel", comment: "Packs small, never wrinkles, and still looks sharp after a long flight.", date: "Nov 2, 2026", verified: true, media: "photo", tile: "linear-gradient(160deg,#d4fc79,#96e6a1)" },
  { id: 6, customer: "Aisha P.", rating: 5, title: "Buying another colour", comment: "The fit is perfect and the fabric feels premium. Already ordered a second one.", date: "Oct 27, 2026", verified: true },
  { id: 7, customer: "Marco L.", rating: 4, title: "Comfortable all day", comment: "Wore it for a full workday and it stayed comfortable. Washes well too.", date: "Oct 19, 2026", verified: true, media: "photo", tile: "linear-gradient(160deg,#fbc2eb,#a6c1ee)" },
  { id: 8, customer: "Priya S.", rating: 5, title: "Lovely gift", comment: "Bought this as a gift and my sister hasn't taken it off since. Beautiful packaging.", date: "Oct 11, 2026", verified: true },
  { id: 9, customer: "Tom H.", rating: 2, title: "Colour faded", comment: "Looked great at first, but the colour faded a little after a few washes.", date: "Oct 4, 2026", verified: false, reply: "Sorry about that, Tom. Our team has emailed you about a replacement." },
  { id: 10, customer: "Hannah W.", rating: 5, title: "Soft and warm", comment: "So soft! It feels like a hug. Worth every penny.", date: "Sep 26, 2026", verified: true, media: "video", tile: "linear-gradient(160deg,#ffecd2,#fcb69f)" },
  { id: 11, customer: "Lucas B.", rating: 4, title: "Solid choice", comment: "Good value for the price. Delivery took a couple of extra days.", date: "Sep 18, 2026", verified: true },
  { id: 12, customer: "Grace O.", rating: 5, title: "My new favourite", comment: "I've worn it almost every day this month. The quality is excellent.", date: "Sep 9, 2026", verified: true, media: "photo", tile: "linear-gradient(160deg,#cfd9df,#e2ebf0)" },
];

const initials = (name) => name.split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();

function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Sample reviews in a stable order on first render (no hydration mismatch);
// "Shuffle" reorders them randomly on the client.
export function useDemoReviews() {
  const [reviews, setReviews] = useState(DEMO_REVIEWS);
  return [reviews, () => setReviews(shuffled(DEMO_REVIEWS))];
}

// Card that frames a demo inside the admin pages (same look as their other cards).
export function DemoPanel({ title, note, onShuffle, children }) {
  return (
    <div
      style={{
        width: "100%", boxSizing: "border-box", background: "#FFFFFF", borderRadius: 18, border: "1px solid #D5E6FB",
        padding: "clamp(18px, 3vw, 26px)", marginBottom: 22, boxShadow: "0 10px 28px rgba(16,34,74,.06)",
        textAlign: "left",
      }}
      className="tr-widget-demo-panel"
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: "clamp(15px, 2vw, 17px)", fontWeight: 750, color: "#10224A", letterSpacing: "-.015em" }}>{title}</span>
          <span style={{ fontSize: 11, fontWeight: 700, color: "#10224A", background: "#EAF4FF", border: "1px solid #8A8A8A", borderRadius: 20, padding: "2px 9px" }}>
            Sample reviews
          </span>
        </div>
        {onShuffle && (
          <button
            type="button"
            onClick={onShuffle}
            style={{
              fontSize: 12.5, fontWeight: 650, color: "#303030", background: "#fff", border: "1px solid #8A8A8A",
              borderRadius: 8, padding: "6px 12px", cursor: "pointer", fontFamily: "inherit",
            }}
          >
            ↻ Shuffle reviews
          </button>
        )}
      </div>
      {note && <p style={{ margin: "0 0 16px", fontSize: 13, color: "#526B7E", lineHeight: 1.55 }}>{note}</p>}
      <div style={{ border: "1px dashed #8A8A8A", borderRadius: 14, background: "#fff", overflow: "hidden" }}>
        {children}
      </div>
    </div>
  );
}

function MediaTile({ r, height = 150, width = "100%" }) {
  if (!r.media) return null;
  return (
    <div
      role="img"
      aria-label={r.media === "video" ? "Customer video" : "Customer photo"}
      style={{ width, height, borderRadius: 8, background: r.tile, position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}
    >
      {r.media === "video" ? (
        <span style={{ width: 40, height: 40, borderRadius: "50%", background: "rgba(0,0,0,.6)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
        </span>
      ) : (
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="rgba(0,0,0,.55)" strokeWidth="1.6" aria-hidden="true">
          <rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M21 16l-5-5-9 8" />
        </svg>
      )}
    </div>
  );
}

const Stars = ({ rating, on, off = "#8A8A8A", size = 14 }) => (
  <span aria-label={`${rating} out of 5 stars`} style={{ display: "inline-flex", gap: 2, fontSize: size, lineHeight: 1 }}>
    {[1, 2, 3, 4, 5].map((i) => <span key={i} aria-hidden="true" style={{ color: i <= rating ? on : off }}>★</span>)}
  </span>
);

const average = (list) => (list.length ? list.reduce((s, r) => s + r.rating, 0) / list.length : 0);

// ── Review Wall (mirrors review-wall.css) ───────────────────────────────────
export function ReviewWallDemo({ reviews, accent = "#6B1A2C", heading = "What Our Customers Say" }) {
  const [filter, setFilter] = useState(0);
  const [query, setQuery] = useState("");
  const avg = average(reviews);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reviews.filter((r) =>
      (!filter || r.rating === filter) &&
      (!q || `${r.customer} ${r.title} ${r.comment}`.toLowerCase().includes(q)));
  }, [reviews, filter, query]);

  const pill = (active) => ({
    padding: "5px 12px", borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap",
    border: `1.5px solid ${active ? accent : "#8A8A8A"}`, background: active ? accent : "#fff", color: active ? "#fff" : "#374151",
    fontFamily: "inherit",
  });

  return (
    <div style={{ padding: "clamp(18px, 3vw, 32px) clamp(14px, 2.5vw, 24px)", color: "#1a1a1a" }}>
      <h2 style={{ fontSize: "clamp(20px, 2.6vw, 28px)", fontWeight: 800, margin: "0 0 20px", textAlign: "center", color: "#1a1a1a" }}>{heading}</h2>

      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 14, marginBottom: 22 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 26, fontWeight: 800, lineHeight: 1 }}>{avg.toFixed(1)}</span>
          <Stars rating={Math.round(avg)} on={accent} size={16} />
          <span style={{ fontSize: 13, color: "#6b7280" }}>{reviews.length} reviews</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button type="button" style={pill(filter === 0)} onClick={() => setFilter(0)} aria-pressed={filter === 0}>All</button>
            {[5, 4, 3, 2, 1].map((n) => (
              <button key={n} type="button" style={pill(filter === n)} onClick={() => setFilter(n)} aria-pressed={filter === n}>
                {n}★ ({reviews.filter((r) => r.rating === n).length})
              </button>
            ))}
          </div>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search reviews..."
            aria-label="Search sample reviews"
            style={{ padding: "7px 12px", border: "1.5px solid #8A8A8A", borderRadius: 20, fontSize: 13, width: 190, boxSizing: "border-box", maxWidth: "100%", background: "#fff", color: "#1a1a1a", fontFamily: "inherit" }}
          />
        </div>
      </div>

      {visible.length === 0 ? (
        <div style={{ textAlign: "center", padding: "40px 12px", color: "#6b7280", fontSize: 14 }}>No reviews match your search.</div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 16, alignItems: "start" }}>
          {visible.slice(0, 9).map((r) => (
            <div key={r.id} style={{ background: "#fff", border: "1px solid #e4e4e4", borderRadius: 14, padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ width: 36, height: 36, borderRadius: "50%", background: accent, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 800, flexShrink: 0 }}>
                  {initials(r.customer)}
                </div>
                <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap", minWidth: 0 }}>
                  <span style={{ fontSize: 13, fontWeight: 700 }}>{r.customer}</span>
                  {r.verified && (
                    <span style={{ fontSize: 10, background: "#f0fdf4", color: "#047857", padding: "2px 6px", borderRadius: 20, border: "1px solid #bbf7d0", fontWeight: 700 }}>✓ Verified</span>
                  )}
                </div>
                <span style={{ fontSize: 11, color: "#6b7280", whiteSpace: "nowrap" }}>{r.date}</span>
              </div>
              <Stars rating={r.rating} on={accent} />
              <div style={{ fontSize: 13, fontWeight: 700 }}>{r.title}</div>
              <p style={{ fontSize: 13.5, color: "#374151", lineHeight: 1.65, margin: 0 }}>{r.comment}</p>
              <MediaTile r={r} />
              {r.reply && (
                <div style={{ fontSize: 12, color: "#374151", background: "#f9fafb", borderLeft: `3px solid ${accent}`, borderRadius: "0 6px 6px 0", padding: "8px 10px", lineHeight: 1.5 }}>
                  <strong>Store reply:</strong> {r.reply}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Reviews Summary (mirrors reviews-summary.css) ───────────────────────────
export function ReviewsSummaryDemo({ reviews, accent = "#6B5BD6", heading = "Customer Reviews" }) {
  const avg = average(reviews);
  const gold = "#f5a623";
  return (
    <div style={{ padding: "clamp(18px, 3vw, 32px) clamp(14px, 3vw, 40px)", color: "#1a1a1a", fontFamily: "'Helvetica Neue', Helvetica, Arial, sans-serif" }}>
      <h2 style={{ textAlign: "center", fontSize: 22, fontWeight: 700, color: accent, margin: "0 0 24px" }}>{heading}</h2>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 36, flexWrap: "wrap", paddingBottom: 20, borderBottom: "1px solid #eee" }}>
        <div style={{ textAlign: "center", minWidth: 140 }}>
          <div style={{ marginBottom: 4 }}><Stars rating={Math.round(avg)} on={gold} size={18} /></div>
          <div style={{ fontSize: 14, fontWeight: 700 }}>{avg.toFixed(1)} out of 5</div>
          <div style={{ fontSize: 12, color: "#6b6b6b", marginTop: 2 }}>Based on {reviews.length} reviews</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 220 }}>
          {[5, 4, 3, 2, 1].map((n) => {
            const count = reviews.filter((r) => r.rating === n).length;
            const pct = reviews.length ? Math.round((count / reviews.length) * 100) : 0;
            return (
              <div key={n} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11.5, color: "#555" }}>
                <span>{n}★</span>
                <div style={{ flex: 1, height: 7, background: "#eee", borderRadius: 4, overflow: "hidden" }}>
                  <div style={{ width: `${pct}%`, height: "100%", background: accent, borderRadius: 4 }} />
                </div>
                <span style={{ width: 26, textAlign: "right", color: "#6b6b6b" }}>{count}</span>
              </div>
            );
          })}
        </div>

        <button type="button" style={{ background: accent, color: "#fff", border: "none", borderRadius: 6, padding: "12px 24px", fontSize: 14, fontWeight: 700, cursor: "default", fontFamily: "inherit" }}>
          Write a Review
        </button>
      </div>

      <div>
        {reviews.slice(0, 4).map((r) => (
          <div key={r.id} style={{ position: "relative", padding: "16px 0", borderBottom: "1px solid #eee" }}>
            <div style={{ position: "absolute", top: 16, right: 0, fontSize: 11, color: "#707070" }}>{r.date}</div>
            <div style={{ marginBottom: 6 }}><Stars rating={r.rating} on={gold} size={13} /></div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <span aria-hidden="true" style={{ width: 24, height: 24, borderRadius: "50%", background: "#f0f0f0", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 13 }}>👤</span>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: "#333" }}>{r.customer}</span>
              {r.verified && <span style={{ fontSize: 10, fontWeight: 700, color: "#fff", background: accent, borderRadius: 3, padding: "1px 6px" }}>Verified</span>}
            </div>
            <div style={{ fontSize: 13.5, fontWeight: 700, margin: "0 0 4px" }}>{r.title}</div>
            <p style={{ fontSize: 13, color: "#444", lineHeight: 1.5, margin: 0 }}>{r.comment}</p>
            {r.media && <div style={{ marginTop: 10 }}><MediaTile r={r} width={140} height={100} /></div>}
            {r.reply && (
              <div style={{ margin: "10px 0 2px", padding: "10px 12px", borderLeft: `3px solid ${accent}`, borderRadius: "0 8px 8px 0", background: "rgba(0,0,0,.035)" }}>
                <span style={{ display: "block", fontSize: 11, fontWeight: 700, letterSpacing: ".05em", textTransform: "uppercase", color: accent }}>Store reply</span>
                <p style={{ margin: "4px 0 0", fontSize: 13.5, lineHeight: 1.55 }}>{r.reply}</p>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
