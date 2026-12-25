// /app/review-requests — Review request emails (Advanced plan).
// The app reads fulfilled orders (optional read_orders scope) and, after the
// chosen delay, sends a "Review Request" event to the shop's Klaviyo and/or
// Shopify Flow, which send the email. See utils/reviewRequests.server.js.
import { useEffect, useState } from "react";
import { useFetcher, useLoaderData, useNavigate, useRevalidator } from "react-router";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import { allowRequest } from "../utils/rateLimit.server";
import { DELAY_CHOICES, METRIC_NAME } from "../utils/reviewRequests";
import {
  ReviewRequestError, connectedTools, getRequestSetting, hasOrderAccess,
  recentRequests, rewardMessage, runForShop, saveRequestSetting, sendTestRequest,
} from "../utils/reviewRequests.server";
import AdvancedPaywall from "../components/AdvancedPaywall";
import PolarisSelect from "../components/PolarisSelect";
import LocalDate from "../components/LocalDate";
import { useActionFeedback } from "../utils/useActionFeedback";
import { BRAND } from "../utils/brand";
import { PCheckbox, PSwitch } from "../components/PolarisFields";
import { Card, Mono, SettingsPage, Steps, Strong, Sub, flag, row } from "../components/SettingsParts";

const TOOL_NAMES = { klaviyo: "Klaviyo", shopify_flow: "Shopify Flow" };

async function pageData(shop, admin) {
  const [setting, tools, coupon, requests, orderAccess] = await Promise.all([
    getRequestSetting(shop).catch(() => null),
    connectedTools(shop),
    prisma.reviewCoupon.findUnique({ where: { shop } }),
    recentRequests(shop),
    hasOrderAccess(admin),
  ]);
  return {
    isPro: true,
    orderAccess,
    tools: tools.map((t) => t.provider),
    setting: {
      enabled: Boolean(setting?.enabled),
      delayDays: setting?.delayDays ?? 7,
      askForMedia: setting?.askForMedia ?? true,
      startedAt: setting?.startedAt ?? null,
      lastRunAt: setting?.lastRunAt ?? null,
      lastError: setting?.lastError ?? null,
    },
    reward: rewardMessage(coupon),
    requests,
  };
}

export async function loader({ request }) {
  const { session, admin } = await authenticate.admin(request);
  if (!(await hasAdvancedAccess(session.shop))) return { isPro: false };
  return pageData(session.shop, admin);
}

export async function action({ request }) {
  const { session, admin } = await authenticate.admin(request);
  const shop = session.shop;
  if (!(await hasAdvancedAccess(shop))) return { ok: false, message: "Review requests are part of the Advanced plan." };
  const form = await request.formData();
  const intent = form.get("intent");
  try {
    if (intent === "save") {
      const enabled = form.get("enabled") === "1";
      if (enabled) {
        if (!(await hasOrderAccess(admin))) return { ok: false, message: "Allow order access first." };
        if (!(await connectedTools(shop)).length) return { ok: false, message: "Connect Klaviyo or Shopify Flow first." };
      }
      await saveRequestSetting(shop, { enabled, delayDays: form.get("delayDays"), askForMedia: form.get("askForMedia") === "1" });
      return { ok: true, message: enabled ? "Review requests are on" : "Saved", data: await pageData(shop, admin) };
    }
    if (intent === "test") {
      if (!allowRequest("reviewRequestTest", shop)) return { ok: false, message: "Please wait a few minutes before sending another test." };
      const { email, warnings } = await sendTestRequest(shop, admin, await getRequestSetting(shop));
      return { ok: true, message: warnings.length ? `Test sent to ${email}, with problems: ${warnings.join("; ")}` : `Test sent to ${email}` };
    }
    if (intent === "run") {
      const setting = await getRequestSetting(shop);
      if (!setting?.enabled) return { ok: false, message: "Turn review requests on first." };
      if (!allowRequest("reviewRequestRun", shop)) return { ok: false, message: "Please wait a few minutes before checking again." };
      const r = await runForShop(shop, admin, setting);
      const data = await pageData(shop, admin);
      if (r.error) return { ok: false, message: r.error, data };
      return { ok: true, message: `${r.queued} new order${r.queued === 1 ? "" : "s"} found, ${r.sent} request${r.sent === 1 ? "" : "s"} sent`, data };
    }
    return { ok: false, message: "Unknown action." };
  } catch (error) {
    if (error instanceof ReviewRequestError) return { ok: false, message: error.message };
    console.error("[review-requests]", error);
    return { ok: false, message: "That didn't work. Please try again." };
  }
}

const STATUS = {
  pending: { tone: "info", label: "Waiting" },
  sent: { tone: "success", label: "Sent" },
  skipped: { tone: "neutral", label: "Skipped" },
  failed: { tone: "critical", label: "Failed" },
};

function ReviewRequests({ initial }) {
  const fetcher = useFetcher();
  const revalidator = useRevalidator();
  const navigate = useNavigate();
  useActionFeedback(fetcher.data, { success: "Saved" });
  const data = fetcher.data?.data || initial;
  const busy = fetcher.state !== "idle";
  const [enabled, setEnabled] = useState(data.setting.enabled);
  const [delayDays, setDelayDays] = useState(String(data.setting.delayDays));
  const [askForMedia, setAskForMedia] = useState(data.setting.askForMedia);
  const [scopeMsg, setScopeMsg] = useState("");
  useEffect(() => {
    if (fetcher.data?.data) setEnabled(fetcher.data.data.setting.enabled);
  }, [fetcher.data]);

  const send = (fields) => fetcher.submit(fields, { method: "post" });
  const save = () => send({ intent: "save", enabled: enabled ? "1" : "0", delayDays, askForMedia: askForMedia ? "1" : "0" });
  const ready = data.orderAccess && data.tools.length > 0;
  const s = data.setting;

  const askAccess = async () => {
    setScopeMsg("");
    try {
      const res = await window.shopify?.scopes?.request(["read_orders"]);
      if (res?.result === "granted-all") revalidator.revalidate();
      else setScopeMsg("Order access wasn't allowed, so review requests can't find your orders.");
    } catch {
      setScopeMsg("The permission window didn't open. Please reload the page and try again.");
    }
  };

  const counts = data.requests.counts;
  const toolBadges = data.tools.map((t) => <s-badge key={t} tone="success">{`${TOOL_NAMES[t]} connected`}</s-badge>);

  return (
    <>
      <Card title="Set up">
        <Steps
          items={[
            {
              done: data.orderAccess,
              title: "Allow order access",
              body: (
                <>
                  <s-text>Trust Reviews reads your fulfilled orders to know who to ask and which products they bought. Nothing about your orders is changed.</s-text>
                  <s-stack {...row}>{data.orderAccess ? <s-badge tone="success">Allowed</s-badge> : <s-button variant="primary" onClick={askAccess}>Allow order access</s-button>}</s-stack>
                  {scopeMsg && <s-text tone="critical">{scopeMsg}</s-text>}
                </>
              ),
            },
            {
              done: data.tools.length > 0,
              title: "Connect the tool that sends your emails",
              body: (
                <>
                  <s-text>The email is sent by your own Klaviyo or Shopify Flow, so it uses your sender name, design and unsubscribe settings.</s-text>
                  <s-stack {...row} gap="small-200">{data.tools.length ? toolBadges : <s-button onClick={() => navigate("/app/integrations")}>Connect Klaviyo or Shopify Flow</s-button>}</s-stack>
                </>
              ),
            },
            {
              title: "Build the email in your tool",
              body: (
                <>
                  <s-text>Click Send a test below once, so the event appears in your tool. Then:</s-text>
                  <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 8, lineHeight: "22px" }}>
                    <li>
                      <b>Klaviyo:</b> create a flow with the metric trigger <Mono>{METRIC_NAME}</Mono>. In the email use{" "}
                      <Mono>{"{{ event.customer_name }}"}</Mono>, <Mono>{"{{ event.product_names }}"}</Mono>, a button linking to{" "}
                      <Mono>{"{{ event.review_url }}"}</Mono>, and <Mono>{"{{ event.reward_message }}"}</Mono> if you give a reward.{" "}
                      <Mono>event.products</Mono> lists each product with its own <Mono>url</Mono> and <Mono>image</Mono>.
                    </li>
                    <li>
                      <b>Shopify Flow:</b> create a workflow with the trigger <Mono>Review Request Due</Mono> (Trust Reviews) and add
                      an email action, using Customer Email, Product Names and Review Link.
                    </li>
                  </ul>
                </>
              ),
            },
          ]}
        />
      </Card>

      <Card title="Review requests" note="Once a day, each order fulfilled after you turn this on gets one request when the delay has passed. Products the customer already reviewed are left out.">
        <PSwitch label="Send review requests" details={!ready && !enabled ? "Finish steps 1 and 2 first." : undefined} disabled={!ready && !enabled} checked={enabled} onChange={setEnabled} />
        <PolarisSelect
          label="Send the request"
          value={delayDays}
          onChange={setDelayDays}
          options={DELAY_CHOICES.map((d) => ({ value: String(d), label: `${d} days after the order is fulfilled` }))}
        />
        <PCheckbox label="Ask for photos and videos" details={'Sets ask_for_photos in the event, so your email can show a line like "Add a photo to help other shoppers".'} checked={askForMedia} onChange={setAskForMedia} />
        <s-box background="subdued" borderRadius="base" padding="small-100">
          <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="center">
            <s-stack>
              <Strong>Reward</Strong>
              <s-text>{data.reward || "No reward is offered. Set up a review coupon to give a discount code for reviewing, or only for reviews with a photo or video."}</s-text>
            </s-stack>
            <s-button onClick={() => navigate("/app/review-coupon")}>{data.reward ? "Change" : "Set up"}</s-button>
          </s-grid>
        </s-box>
        <s-stack {...row} gap="small-200">
          <s-button variant="primary" onClick={save} loading={flag(busy)}>Save</s-button>
          <s-button onClick={() => send({ intent: "test" })} disabled={flag(busy || !data.tools.length)}>Send a test</s-button>
          {s.enabled && <s-button onClick={() => send({ intent: "run" })} disabled={flag(busy)}>Check orders now</s-button>}
        </s-stack>
        {s.enabled && (
          <Sub>
            On since <LocalDate value={s.startedAt} />
            {s.lastRunAt ? <> · last checked <LocalDate value={s.lastRunAt} options={{ hour: "numeric", minute: "2-digit" }} /></> : " · first check within a day"}
          </Sub>
        )}
        {s.enabled && s.lastError && <s-banner tone="warning">{s.lastError}</s-banner>}
      </Card>

      <Card title="Recent requests">
        <s-grid gridTemplateColumns="repeat(4, 1fr)" gap="base">
          {[["sent", "Sent"], ["pending", "Waiting"], ["skipped", "Skipped"], ["failed", "Failed"]].map(([k, label]) => (
            <s-stack key={k}><span style={{ fontSize: 20, lineHeight: "28px", fontWeight: 650 }}>{counts[k]}</span><Sub>{label}</Sub></s-stack>
          ))}
        </s-grid>
        {!data.requests.rows.length ? (
          <Sub>No requests yet. Orders show up here after they are fulfilled.</Sub>
        ) : (
          <s-table>
            <s-table-header-row>
              <s-table-header listSlot="primary">Order</s-table-header>
              <s-table-header>Customer</s-table-header>
              <s-table-header>Products</s-table-header>
              <s-table-header>Status</s-table-header>
              <s-table-header>Date</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {data.requests.rows.map((r) => (
                <s-table-row key={r.id}>
                  <s-table-cell>{r.orderName}</s-table-cell>
                  <s-table-cell>{r.customer || "—"}</s-table-cell>
                  <s-table-cell>{r.products.join(", ")}</s-table-cell>
                  <s-table-cell>
                    <s-stack gap="small-400">
                      <s-badge tone={STATUS[r.status]?.tone || "neutral"}>{STATUS[r.status]?.label || r.status}</s-badge>
                      {r.note && <Sub>{r.note}</Sub>}
                    </s-stack>
                  </s-table-cell>
                  <s-table-cell><LocalDate value={r.sentAt || r.sendAfter} /></s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        )}
      </Card>
    </>
  );
}

export default function ReviewRequestsPage() {
  const data = useLoaderData();
  if (!data.isPro) {
    return (
      <AdvancedPaywall
        title="Review requests — Advanced Plan"
        description="Ask every customer for a review a few days after their order arrives."
        features={[
          "Sent through your own Klaviyo or Shopify Flow",
          "Choose the delay after fulfillment",
          "Ask for photos and videos",
          "Skips products already reviewed",
        ]}
        accentColor={BRAND.blue}
      />
    );
  }
  return (
    <SettingsPage title="Review requests" advanced intro="Email customers a link to review what they bought.">
      <ReviewRequests initial={data} />
    </SettingsPage>
  );
}
