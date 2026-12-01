// Admin block on the customer details page (Built for Shopify 5.11.2): lists the
// product reviews this customer has left in Trust Reviews. The customer id comes
// from the page; the app backend looks the reviews up by the customer's email.
import "@shopify/ui-extensions/preact";
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";

export default async () => {
  render(<ReviewsBlock />, document.body);
};

const STATUS_TONE = { approved: "success", pending: "warning", rejected: "critical" };

function Stars({ rating }) {
  const n = Math.max(0, Math.min(5, Number(rating) || 0));
  return <s-text>{"★".repeat(n)}{"☆".repeat(5 - n)} ({n}/5)</s-text>;
}

function ReviewsBlock() {
  const customerId = shopify.data?.selected?.[0]?.id;
  const [state, setState] = useState({ loading: true });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!customerId) { setState({ loading: false, error: "Open a customer to see their reviews." }); return; }
      try {
        // A relative URL goes to the app backend and carries the session token.
        const res = await fetch(`/api/admin-customer-reviews?customerId=${encodeURIComponent(customerId)}`);
        const json = await res.json();
        if (!cancelled) setState({ loading: false, ...json });
      } catch {
        if (!cancelled) setState({ loading: false, error: "Reviews couldn't be loaded right now. Please try again." });
      }
    }
    load();
    return () => { cancelled = true; };
  }, [customerId]);

  const { loading, error, reviews = [], total = 0 } = state;

  return (
    <s-admin-block heading="Trust Reviews">
      {loading && <s-text>Loading reviews…</s-text>}

      {!loading && error && <s-banner tone="critical"><s-text>{error}</s-text></s-banner>}

      {!loading && !error && reviews.length === 0 && (
        <s-text tone="subdued">This customer hasn&apos;t submitted any product reviews yet.</s-text>
      )}

      {!loading && !error && reviews.length > 0 && (
        <s-stack direction="block" gap="base">
          <s-text type="strong">
            {total} review{total === 1 ? "" : "s"} from this customer
          </s-text>
          {reviews.map((r, i) => (
            <s-stack key={r.id} direction="block" gap="small-200">
              {i > 0 && <s-divider />}
              <s-stack direction="inline" gap="small-200" alignItems="center">
                <Stars rating={r.rating} />
                <s-badge tone={STATUS_TONE[r.status] || "auto"}>{r.status}</s-badge>
              </s-stack>
              <s-text type="strong">{r.productTitle}</s-text>
              {r.title && <s-text>{r.title}</s-text>}
              {r.comment && <s-text tone="subdued">{r.comment}</s-text>}
              <s-text tone="subdued">{new Date(r.createdAt).toLocaleDateString()}</s-text>
            </s-stack>
          ))}
          {total > reviews.length && (
            <s-text tone="subdued">Showing the latest {reviews.length}. Open Trust Reviews to see all of them.</s-text>
          )}
        </s-stack>
      )}
    </s-admin-block>
  );
}
