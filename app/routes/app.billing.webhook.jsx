// app/routes/app.billing.webhook.jsx
// Register this in your shopify.app.toml:
// [[webhooks.subscriptions]]
// topics = ["app_subscriptions/update"]
// uri = "/app/billing/webhook"

import { authenticate } from "../shopify.server";
import db from "../db.server";

export const action = async ({ request }) => {
  const { topic, shop, payload } = await authenticate.webhook(request);

  if (topic === "APP_SUBSCRIPTIONS_UPDATE") {
    const sub = payload?.app_subscription;
    if (!sub) return new Response("ok", { status: 200 });

    // active | pending | cancelled | expired | declined | frozen
    const status = String(sub.status || "").toLowerCase();
    const subscriptionId = sub.admin_graphql_api_id || null;

    if (status === "active") {
      await db.shopPlan.upsert({
        where: { shop },
        update: { plan: "advanced", subscriptionId, status: "active", billingStartedAt: new Date() },
        create: { shop, plan: "advanced", subscriptionId, status: "active", billingStartedAt: new Date() },
      });
    } else if (status && status !== "pending") {
      // Only the subscription the store is actually on can end its plan. A
      // declined re-upgrade, or the old subscription Shopify cancels when a
      // plan is replaced (that event can arrive after the new one's
      // "active"), must not downgrade a paying store.
      const current = await db.shopPlan.findUnique({ where: { shop } });
      const isCurrent = !current?.subscriptionId || current.subscriptionId === subscriptionId;
      if (isCurrent) {
        await db.shopPlan.upsert({
          where: { shop },
          update: { plan: "free", subscriptionId: null, status: status === "cancelled" ? "cancelled" : "expired" },
          create: { shop, plan: "free", status: "active" },
        });
      }
    }
    // "pending": the merchant hasn't approved the charge yet; nothing changes.
  }

  return new Response("ok", { status: 200 });
};
