// app/components/ImprovementReport.jsx
// Dashboard "AI improvement report" (Polaris web components). The report is
// made on request from the store's 1-3 star reviews (POST /app/ai-insights).
import { useFetcher, Link } from "react-router";
import LocalDate from "./LocalDate";
import { useActionFeedback } from "../utils/useActionFeedback";

export default function ImprovementReport({ report, isPro, aiEnabled }) {
  const fetcher = useFetcher();
  useActionFeedback(fetcher.data, { success: "Report ready" });
  const busy = fetcher.state !== "idle";
  const current = fetcher.data?.report || report;
  const items = Array.isArray(current?.items) ? current.items : [];

  const generate = () => fetcher.submit({}, { method: "post", action: "/app/ai-insights" });

  return (
    <s-section>
      <s-stack gap="base">
        <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="center">
          <s-heading>AI improvement report</s-heading>
          {isPro && aiEnabled ? (
            <s-button onClick={generate} loading={busy ? "" : undefined}>
              {current ? "Make a new report" : "Make report"}
            </s-button>
          ) : <span />}
        </s-grid>
        <s-text color="subdued">What unhappy customers mention most, turned into action items. Uses your 1–3 star reviews from the last 90 days.</s-text>

        {!isPro && (
          <s-banner tone="info">
            AI reports are part of the Advanced plan. <Link to="/app/billing">See plans</Link>
          </s-banner>
        )}
        {isPro && !aiEnabled && <s-banner tone="warning">Connect your AI (ChatGPT, Claude or Gemini) under <s-link href="/app/integrations">Integrations</s-link> to use this.</s-banner>}

        {items.length > 0 ? (
          <s-stack gap="small">
            {items.map((item, i) => (
              <s-box key={`${i}-${item.title}`} padding="small-100" background="subdued" borderRadius="base">
                <s-stack gap="small-300">
                  <s-text type="strong">{`${i + 1}. ${item.title}`}</s-text>
                  {item.detail && <s-paragraph>{item.detail}</s-paragraph>}
                </s-stack>
              </s-box>
            ))}
            <s-text color="subdued">
              Based on {current.reviewCount} review{current.reviewCount === 1 ? "" : "s"} · made <LocalDate value={current.generatedAt} />.
              AI can make mistakes, so check the reviews before acting.
            </s-text>
          </s-stack>
        ) : (
          isPro && aiEnabled && !busy && <s-text color="subdued">No report yet.</s-text>
        )}
      </s-stack>
    </s-section>
  );
}
