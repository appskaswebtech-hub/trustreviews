// /app/store-sync — Multi-store sync (Advanced plan). Link another store of
// the same merchant with a one-time code and copy its published reviews here
// for products with the same handle. See utils/storeSync.server.js.
import { useState } from "react";
import { useFetcher, useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import { allowRequest } from "../utils/rateLimit.server";
import {
  StoreSyncError, createLinkCode, getStoreLinks, removeStoreLink, syncLinksForShop, redeemLinkCode,
} from "../utils/storeSync.server";
import AdvancedPaywall from "../components/AdvancedPaywall";
import LocalDate from "../components/LocalDate";
import { useActionFeedback } from "../utils/useActionFeedback";
import { confirmDialog } from "../utils/dialogs";
import { BRAND } from "../utils/brand";
import { PCheckbox, PTextField } from "../components/PolarisFields";
import { Card, SettingsPage, Strong, Sub, copyText, flag, row } from "../components/SettingsParts";


export async function loader({ request }) {
  const { session } = await authenticate.admin(request);
  if (!(await hasAdvancedAccess(session.shop))) return { isPro: false };
  return { isPro: true, shop: session.shop, links: await getStoreLinks(session.shop) };
}

export async function action({ request }) {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;
  if (!(await hasAdvancedAccess(shop))) return { ok: false, message: "Multi-store sync is part of the Advanced plan." };
  const form = await request.formData();
  const intent = form.get("intent");
  const done = async (message, extra = {}) => ({ ok: true, message, links: await getStoreLinks(shop), ...extra });
  try {
    if (intent === "code") {
      await createLinkCode(shop);
      return done("Link code ready");
    }
    if (intent === "link") {
      if (!allowRequest("linkCode", shop)) return { ok: false, message: "Too many tries. Please wait a few minutes." };
      const link = await redeemLinkCode(shop, form.get("code"), { publish: form.get("publish") === "1" });
      const result = await syncLinksForShop(shop, { id: link.id, hasAccess: hasAdvancedAccess });
      return done(result.error ? "Store linked, but the first sync didn't finish" : `Store linked: ${result.copied} review${result.copied === 1 ? "" : "s"} copied`);
    }
    if (intent === "sync") {
      const result = await syncLinksForShop(shop, { id: form.get("id"), hasAccess: hasAdvancedAccess });
      if (result.error) return { ok: false, message: result.error, links: await getStoreLinks(shop) };
      return done(`Synced: ${result.copied} new, ${result.updated} updated, ${result.hidden} hidden`);
    }
    if (intent === "remove") {
      const { removed } = await removeStoreLink(shop, form.get("id"), { removeCopies: form.get("removeCopies") === "1" });
      return done(removed ? `Link removed with ${removed} copied review${removed === 1 ? "" : "s"}` : "Link removed");
    }
    return { ok: false, message: "Unknown action." };
  } catch (error) {
    if (error instanceof StoreSyncError) return { ok: false, message: error.message };
    console.error("[store-sync]", error);
    return { ok: false, message: "That didn't work. Please try again." };
  }
}

function SyncResult({ link }) {
  const r = link.lastResult;
  if (!link.lastSyncedAt || !r) return <Sub>Not synced yet.</Sub>;
  return (
    <s-text tone={r.error ? "critical" : undefined} color={r.error ? undefined : "subdued"}>
      Last sync <LocalDate value={link.lastSyncedAt} />:{" "}
      {r.error || `${r.copied} new, ${r.updated} updated, ${r.hidden} hidden${r.unmatched ? `, ${r.unmatched} not copied (no product with the same handle here)` : ""}.`}
    </s-text>
  );
}

function StoreSync({ data }) {
  const fetcher = useFetcher();
  useActionFeedback(fetcher.data, { success: "Saved" });
  const links = (fetcher.data?.links) || data.links;
  const busy = fetcher.state !== "idle";
  const [code, setCode] = useState("");
  const [publish, setPublish] = useState(true);
  const send = (fields) => fetcher.submit(fields, { method: "post" });
  const codeOk = code.replace(/[^a-z0-9]/gi, "").length === 10;

  if (!links.available) {
    return <Card><Sub>Multi-store sync becomes available after the latest app update is installed.</Sub></Card>;
  }

  return (
    <>
      <Card
        title="Copy reviews from another store"
        note="Published reviews from the other store are copied here for products with the same handle (the end of the product's web address). Changes there are copied again every night, or when you click Sync now. Shoppers' emails are not copied."
      >
        {links.incoming.map((l) => (
          <s-box key={l.id} border="base" borderRadius="base" padding="base">
            <s-stack gap="small-200">
              <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="center">
                <s-stack gap="small-400">
                  <Strong>{l.sourceShop}</Strong>
                  <Sub>{l.copied} review{l.copied === 1 ? "" : "s"} copied · {l.publish ? "published right away" : "waiting for your approval"}</Sub>
                </s-stack>
                <s-stack {...row} gap="small-200">
                  <s-button onClick={() => send({ intent: "sync", id: String(l.id) })} disabled={flag(busy)}>Sync now</s-button>
                  <s-button commandFor={`sync-more-${l.id}`} disabled={flag(busy)} icon="menu-horizontal" accessibilityLabel="More actions" />
                  <s-menu id={`sync-more-${l.id}`} accessibilityLabel="More actions">
                    <s-button onClick={() => send({ intent: "remove", id: String(l.id), removeCopies: "0" })}>Unlink, keep reviews</s-button>
                    <s-button
                      tone="critical"
                      onClick={async () => {
                        const ok = await confirmDialog(`The ${l.copied} review${l.copied === 1 ? "" : "s"} copied from ${l.sourceShop} will be deleted from this store. This cannot be undone.`, {
                          title: "Unlink and remove copies?", confirmLabel: "Remove copies", destructive: true,
                        });
                        if (ok) send({ intent: "remove", id: String(l.id), removeCopies: "1" });
                      }}
                    >
                      Unlink and remove copies
                    </s-button>
                  </s-menu>
                </s-stack>
              </s-grid>
              <SyncResult link={l} />
            </s-stack>
          </s-box>
        ))}
        <s-grid gridTemplateColumns="minmax(0, 260px) auto" gap="small-200" alignItems="end">
          <PTextField label="Link code from the other store" placeholder="ABCDE-FGHJK" autocomplete="off" value={code} onInput={(v) => setCode(v.slice(0, 11))} onEnter={() => codeOk && send({ intent: "link", code, publish: publish ? "1" : "0" })} />
          <s-button variant="primary" loading={flag(busy)} disabled={flag(!codeOk)} onClick={() => send({ intent: "link", code, publish: publish ? "1" : "0" })}>Link store</s-button>
        </s-grid>
        <PCheckbox label="Publish copied reviews right away" details="Otherwise they wait for your approval on the Product Reviews page." checked={publish} onChange={setPublish} />
        <Sub>Get the code in the other store: Trust Reviews → Store sync → Create link code. Trust Reviews must be installed on both stores.</Sub>
      </Card>

      <Card
        title="Share this store's reviews"
        note="Make a code here and enter it in your other store to copy this store's published reviews there. The code works once, for 30 minutes."
        action={<s-button onClick={() => send({ intent: "code" })} loading={flag(busy)}>{links.code ? "Make a new code" : "Create link code"}</s-button>}
      >
        {links.code && (
          <s-stack {...row} gap="small-200">
            <b style={{ fontFamily: "ui-monospace, monospace", fontSize: 18, letterSpacing: "0.12em" }}>{links.code.code}</b>
            <s-button variant="tertiary" icon="clipboard" onClick={() => copyText(links.code.code, "Code copied")}>Copy</s-button>
            <Sub>Expires <LocalDate value={links.code.expiresAt} options={{ hour: "numeric", minute: "2-digit" }} /></Sub>
          </s-stack>
        )}
        {links.outgoing.length > 0 && (
          <s-stack gap="small-200">
            <s-divider />
            <Strong>Stores copying this store&apos;s reviews</Strong>
            {links.outgoing.map((l) => (
              <s-grid key={l.id} gridTemplateColumns="1fr auto" gap="base" alignItems="center">
                <s-text>{l.targetShop}</s-text>
                <s-button variant="tertiary" tone="critical" onClick={() => send({ intent: "remove", id: String(l.id), removeCopies: "0" })} disabled={flag(busy)}>Stop sharing</s-button>
              </s-grid>
            ))}
            <Sub>Stopping keeps the reviews already copied there; they just stop updating.</Sub>
          </s-stack>
        )}
      </Card>
    </>
  );
}

export default function StoreSyncPage() {
  const data = useLoaderData();
  if (!data.isPro) {
    return (
      <AdvancedPaywall
        title="Multi-store sync — Advanced Plan"
        description="Selling the same products in several Shopify stores? Show the same reviews in all of them."
        features={[
          "Link your stores with a one-time code",
          "Reviews copied for products with the same handle",
          "Changes copied again every night",
          "Shoppers' emails are never copied",
        ]}
        accentColor={BRAND.blue}
      />
    );
  }
  return (
    <SettingsPage title="Store sync" advanced intro="Share reviews between your Shopify stores.">
      <StoreSync data={data} />
    </SettingsPage>
  );
}
