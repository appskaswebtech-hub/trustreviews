// app/components/SetupGuide.jsx
// Dashboard "Setup guide": which first steps are done. Polaris web
// components. Theme steps use the same /app/theme-status result as the
// Store setup card (shared fetcher key, loaded once by ThemeStatusCard).
import { useFetcher } from "react-router";
import { buildSetupSteps } from "../utils/setupSteps";

export default function SetupGuide({ facts, shop, apiKey, onImport, onOpenWidgets, onGoToReviews, onDismiss }) {
  const theme = useFetcher({ key: "theme-status" });
  const steps = buildSetupSteps(facts, theme.data);
  const done = steps.filter((s) => s.state === "done").length;
  if (done === steps.length) return null;

  const embedUrl = `https://${shop}/admin/themes/current/editor?context=apps&activateAppId=${encodeURIComponent(apiKey)}/app-embed`;
  const actions = {
    embed: <s-button href={embedUrl} target="_blank">Open theme editor</s-button>,
    reviews: <s-button onClick={onImport}>Import reviews</s-button>,
    widget: <s-button onClick={onOpenWidgets}>Choose a widget</s-button>,
    customize: <s-button onClick={onOpenWidgets}>Customize widgets</s-button>,
    reply: <s-button onClick={onGoToReviews}>Go to reviews</s-button>,
  };

  return (
    <s-section>
      <s-stack gap="base">
        <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="base">
          <s-stack gap="small-200">
            <s-heading>Setup guide</s-heading>
            <s-text color="subdued">{`${done} of ${steps.length} complete`}</s-text>
          </s-stack>
          <s-button variant="tertiary" onClick={onDismiss}>Dismiss</s-button>
        </s-stack>

        <div
          role="progressbar"
          aria-label="Setup progress"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={done}
          style={{ height: 8, borderRadius: 4, background: "#E3E3E3", overflow: "hidden" }}
        >
          <div style={{ width: `${(done / steps.length) * 100}%`, height: "100%", background: "#303030", transition: "width .3s ease" }} />
        </div>

        <s-stack gap="small">
          {steps.map((step) => (
            <s-box key={step.key} padding="small" borderRadius="base" background={step.state === "done" ? undefined : "subdued"}>
              <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="base">
                <s-stack direction="inline" alignItems="center" gap="small">
                  {step.state === "done" && <s-badge tone="success">Done</s-badge>}
                  {step.state === "todo" && <s-badge>To do</s-badge>}
                  {step.state === "checking" && <s-badge tone="info">Checking…</s-badge>}
                  {step.state === "unknown" && <s-badge tone="warning">Check in theme editor</s-badge>}
                  <s-text type={step.state === "done" ? undefined : "strong"}>{step.title}</s-text>
                </s-stack>
                {(step.state === "todo" || step.state === "unknown") && actions[step.key]}
              </s-stack>
            </s-box>
          ))}
        </s-stack>
      </s-stack>
    </s-section>
  );
}
