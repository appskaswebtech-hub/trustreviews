// app/components/RatingSummaryCard.jsx
// Ratings breakdown: one bar per star level, filled against the approved total.
// Shown on the Analytics page (moved from the old dashboard, December 2026).
const row = { direction: "inline", alignItems: "center" };
const Line = ({ columns = "1fr auto", children }) => (
  <s-grid gridTemplateColumns={columns} gap="base" alignItems="center">{children}</s-grid>
);

export default function RatingSummaryCard({ approvedCount, ratingBreakdown, newThisWeek }) {
  const total = approvedCount || 0;
  return (
    <s-section accessibilityLabel="Ratings breakdown">
      <s-stack gap="base">
        <Line>
          <s-heading>Ratings breakdown</s-heading>
          <s-stack {...row} gap="small-200">
            <s-text color="subdued">Based on {total} approved</s-text>
            {newThisWeek > 0 && <s-badge tone="info">+{newThisWeek} this week</s-badge>}
          </s-stack>
        </Line>
        {[5, 4, 3, 2, 1].map((n) => {
          const count = ratingBreakdown?.[n] || 0;
          return (
            <Line key={n} columns="52px 1fr 32px">
              <s-text color="subdued">{n} star</s-text>
              <div aria-hidden="true" style={{ height: 8, borderRadius: 4, background: "#ebebeb", overflow: "hidden" }}>
                <div style={{ height: 8, width: `${total ? Math.min(100, (count / total) * 100) : 0}%`, background: "#303030" }} />
              </div>
              <s-text>{count}</s-text>
            </Line>
          );
        })}
      </s-stack>
    </s-section>
  );
}
