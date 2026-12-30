// app/components/QuickSetupCard.jsx
// Dashboard "Quick setup": the basic review setup as real theme blocks, so the
// merchant sees and customizes each one in the Theme Editor (nothing is injected
// by script). Each button opens the Theme Editor with that block already added;
// the merchant only clicks Save. Shopify lets a link add one block at a time.
// Status comes from /app/theme-status (shared fetcher with ThemeStatusCard).
import { useFetcher } from "react-router";

const STEPS = [
  {
    key: "star_rating_badge",
    title: "Star rating under the product title",
    text: "Adds the Product Page Star Rating block to your product page. It sits under the title.",
    handle: "star_rating",
    target: "mainSection",
  },
  {
    key: "write_review",
    title: "Reviews and Write a Review",
    text: "Adds the Reviews + Write a Review block under the product.",
    handle: "review",
    target: "newAppsSection",
  },
  {
    key: "collection_ratings",
    title: "Star ratings on product cards",
    text: "Turns on Collection Star Ratings for collection, home and search pages.",
    handle: "collection-ratings",
    embed: true,
  },
];

function editorUrl(shop, apiKey, step) {
  const id = `${encodeURIComponent(apiKey)}/${encodeURIComponent(step.handle)}`;
  const base = `https://${shop}/admin/themes/current/editor`;
  return step.embed
    ? `${base}?context=apps&activateAppId=${id}`
    : `${base}?template=product&addAppBlockId=${id}&target=${step.target}`;
}

// Same call the Widgets page makes before opening the Theme Editor: it lets the
// new star block move itself under the product title (snippets/block-position).
function recordInstall(widgetKey) {
  const fd = new FormData();
  fd.set("widgetKey", widgetKey);
  fetch("/app/widgets", { method: "POST", body: fd, keepalive: true }).catch(() => {});
}

const Line = ({ children }) => (
  <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="center">{children}</s-grid>
);

export default function QuickSetupCard() {
  const theme = useFetcher({ key: "theme-status" }).data;
  if (!theme?.readable || !theme.shop || !theme.apiKey) return null;

  const activeKeys = new Set((theme.widgets || []).filter((w) => w.active).map((w) => w.key));
  const done = STEPS.filter((s) => activeKeys.has(s.key)).length;
  const embedUrl = `https://${theme.shop}/admin/themes/current/editor?context=apps&activateAppId=${encodeURIComponent(theme.apiKey)}/app-embed`;

  return (
    <s-section accessibilityLabel="Quick setup">
      <s-stack gap="base">
        <s-stack>
          <s-stack direction="inline" alignItems="center" gap="small-200">
            <s-heading>Quick setup</s-heading>
            <s-badge tone={done === STEPS.length ? "success" : undefined}>{done} of {STEPS.length} added</s-badge>
          </s-stack>
          <s-text color="subdued">
            Each button opens the Theme Editor with the block already added. Click Save there, then move or style the block like any other theme block.
          </s-text>
        </s-stack>

        {!theme.embedOn && (
          <>
            <s-divider />
            <Line>
              <s-stack>
                <s-text type="strong">First: turn on Trust Reviews Engine</s-text>
                <s-text color="subdued">The blocks below need the app embed to show reviews.</s-text>
              </s-stack>
              <s-button variant="primary" href={embedUrl} target="_top">Turn on</s-button>
            </Line>
          </>
        )}

        {STEPS.map((step) => {
          const added = activeKeys.has(step.key);
          return (
            <s-stack key={step.key} gap="base">
              <s-divider />
              <Line>
                <s-stack>
                  <s-stack direction="inline" alignItems="center" gap="small-200">
                    <s-text type="strong">{step.title}</s-text>
                    {added && <s-badge tone="success">Added</s-badge>}
                  </s-stack>
                  <s-text color="subdued">{step.text}</s-text>
                </s-stack>
                <s-button
                  variant={added ? undefined : "primary"}
                  href={editorUrl(theme.shop, theme.apiKey, step)}
                  target="_top"
                  onClick={added ? undefined : () => recordInstall(step.key)}
                >
                  {added ? "Customize" : step.embed ? "Turn on" : "Add to theme"}
                </s-button>
              </Line>
            </s-stack>
          );
        })}
      </s-stack>
    </s-section>
  );
}
