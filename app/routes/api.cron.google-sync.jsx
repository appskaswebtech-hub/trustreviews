import { runDailySync } from "../utils/google-business.server";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import { isAuthorizedCronRequest } from "../utils/cronAuth.server";
import { syncAllStoreLinks } from "../utils/storeSync.server";
import { runAllReviewRequests } from "../utils/reviewRequests.server";

// Daily jobs, called by the server's crontab: Google Business Profile review
// sync, multi-store review sync (Store sync page), then review request emails
// (Review requests page).
//   curl -s -X POST -H "Authorization: Bearer $CRON_SECRET" https://<app>/api/cron/google-sync
// Needs CRON_SECRET in .env; without it the endpoint stays closed.
export async function action({ request }) {
  if (!process.env.CRON_SECRET) {
    return Response.json({ ok: false, error: "CRON_SECRET is not set" }, { status: 503 });
  }
  if (!isAuthorizedCronRequest(request)) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const startedAt = Date.now();
  const summary = await runDailySync({ hasAccess: hasAdvancedAccess });
  console.log(
    `[cron/google-sync] checked=${summary.checked} synced=${summary.synced} failed=${summary.failed} skipped=${summary.skipped} in ${Date.now() - startedAt}ms`,
  );
  const storeSync = await syncAllStoreLinks({ hasAccess: hasAdvancedAccess });
  console.log(`[cron/store-sync] links=${storeSync.links} failed=${storeSync.failed}`);
  const reviewRequests = await runAllReviewRequests({ hasAccess: hasAdvancedAccess });
  console.log(`[cron/review-requests] shops=${reviewRequests.shops} failed=${reviewRequests.failed}`);
  return Response.json({ ok: true, ...summary, storeSync, reviewRequests });
}

export function loader() {
  return Response.json({ ok: false, error: "Use POST" }, { status: 405 });
}
