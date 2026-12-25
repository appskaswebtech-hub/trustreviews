// app/routes/app.api-access.jsx
// Lets an Advanced-plan merchant generate / regenerate / revoke the key used by
// the public reviews API (routes/api.public-reviews.jsx).
import { useFetcher, useLoaderData } from "react-router";
import { randomBytes } from "node:crypto";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import AdvancedPaywall from "../components/AdvancedPaywall";
import { BRAND } from "../utils/brand";
import { confirmDialog } from "../utils/dialogs";
import ResultBanner from "../components/ResultBanner";
import { useActionFeedback } from "../utils/useActionFeedback";
import LocalDate from "../components/LocalDate";
import { Card, Code, Mono, SettingsPage, flag, row } from "../components/SettingsParts";

export async function loader({ request }) {
  const { session } = await authenticate.admin(request);
  const isPro = await hasAdvancedAccess(session.shop);
  const row = isPro ? await db.storeApiKey.findUnique({ where: { shop: session.shop } }) : null;
  return {
    isPro,
    apiKey: row?.key || "",
    lastUsedAt: row?.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    baseUrl: (process.env.SHOPIFY_APP_URL || new URL(request.url).origin).replace(/\/$/, ""),
  };
}

export async function action({ request }) {
  const { session } = await authenticate.admin(request);
  if (!(await hasAdvancedAccess(session.shop))) return { ok: false, message: "The reviews API requires the Advanced plan." };
  const { intent } = await request.json();

  if (intent === "revoke") {
    await db.storeApiKey.deleteMany({ where: { shop: session.shop } });
    return { ok: true, message: "API key revoked" };
  }
  // generate / regenerate — the old key stops working immediately
  const key = "trk_" + randomBytes(24).toString("hex");
  await db.storeApiKey.upsert({
    where: { shop: session.shop },
    update: { key, lastUsedAt: null },
    create: { shop: session.shop, key },
  });
  return { ok: true, message: "New API key generated" };
}

const PARAMS = [
  ["product_id", "Only reviews of this Shopify product id"],
  ["rating", "Only reviews with this star rating (1-5)"],
  ["sort", "newest (default) or highest"],
  ["limit", "Reviews per page, 1-100 (default 20)"],
  ["page", "Page number, starting at 1"],
];

const SAMPLE_RESPONSE = `{
  "shop": "your-store.myshopify.com",
  "average": 4.6, "count": 128,
  "page": 1, "limit": 10, "total": 128,
  "reviews": [
    { "id": 1, "productId": "123456", "customer": "Sam", "rating": 5,
      "title": "Great", "comment": "...", "createdAt": "2026-10-01T10:00:00.000Z",
      "mediaUrl": null, "mediaType": null, "reply": null, "repliedAt": null }
  ]
}`;

export default function ApiAccessPage() {
  const { isPro, apiKey, lastUsedAt, baseUrl } = useLoaderData();
  const fetcher = useFetcher();
  const busy = fetcher.state !== "idle";
  // Failures already show as the red banner below; success becomes a toast.
  useActionFeedback(fetcher.data, { silent: (r) => r.ok === false });

  const run = async (intent, confirmMsg) => {
    if (confirmMsg && !(await confirmDialog(confirmMsg, { title: intent === "revoke" ? "Revoke API key?" : "Generate a new key?", confirmLabel: intent === "revoke" ? "Revoke" : "Generate", destructive: true }))) return;
    fetcher.submit({ intent }, { method: "POST", encType: "application/json" });
  };

  const endpoint = `${baseUrl}/api/public-reviews`;
  const example = `curl "${endpoint}?key=${apiKey || "YOUR_API_KEY"}&limit=10"`;

  if (!isPro) {
    return (
      <AdvancedPaywall
        title="Reviews API — Advanced Plan"
        description="Fetch your store's reviews from your own website or app with a private API key."
        features={["Private API key per store", "Filter by product, rating and sort", "Pagination, up to 100 reviews per call", "Everything else in Advanced"]}
        accentColor={BRAND.blueText}
      />
    );
  }

  return (
    <SettingsPage title="API access" advanced intro="Fetch this store's approved reviews from your own website, app or backend. Every store has its own key, so keep it private.">
      <Card
        title="API key"
        note={apiKey ? (lastUsedAt ? <>Last used <LocalDate value={lastUsedAt} /></> : "Not used yet") : "No key yet."}
        action={!apiKey && <s-button variant="primary" loading={flag(busy)} onClick={() => run("generate")}>Generate API key</s-button>}
      >
        {apiKey && (
          <>
            <Code>{apiKey}</Code>
            <s-stack {...row} gap="small-200">
              <s-button disabled={flag(busy)} onClick={() => run("generate", "Generate a new key? The current key stops working immediately.")}>Regenerate</s-button>
              <s-button tone="critical" disabled={flag(busy)} onClick={() => run("revoke", "Revoke the key? Anything using it will stop working.")}>Revoke</s-button>
            </s-stack>
          </>
        )}
        {fetcher.data?.ok === false && <ResultBanner ok={false} message={fetcher.data.message} failedTitle="Couldn't complete that" />}
      </Card>
      <Card title="Request">
        <Code>{`GET ${endpoint}`}</Code>
        <s-text>Send the key as <Mono>?key=</Mono>, or as an <Mono>{"Authorization: Bearer <key>"}</Mono> / <Mono>X-API-Key</Mono> header.</s-text>
        <s-table>
          <s-table-header-row><s-table-header listSlot="primary">Parameter</s-table-header><s-table-header>What it does</s-table-header></s-table-header-row>
          <s-table-body>{PARAMS.map(([name, text]) => <s-table-row key={name}><s-table-cell><Mono>{name}</Mono></s-table-cell><s-table-cell>{text}</s-table-cell></s-table-row>)}</s-table-body>
        </s-table>
      </Card>
      <Card title="Example"><Code>{example}</Code></Card>
      <Card title="Response"><Code copy={false}>{SAMPLE_RESPONSE}</Code></Card>
    </SettingsPage>
  );
}
