// POST /app/ab-tests — start or end a design A/B test (Analytics page).
// Advanced plan only.
import { authenticate } from "../shopify.server";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import { AbTestError, endAbTest, getAbTests, startAbTest } from "../utils/abTests.server";

export async function action({ request }) {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;
  if (!(await hasAdvancedAccess(shop))) return { ok: false, message: "Design tests are part of the Advanced plan." };
  const form = await request.formData();
  const intent = form.get("intent");
  try {
    if (intent === "start") {
      await startAbTest(shop, String(form.get("widgetKey") || ""), String(form.get("styleB") || ""));
      return { ok: true, message: "Test started", tests: await getAbTests(shop) };
    }
    if (intent === "end") {
      const useB = form.get("useB") === "1";
      await endAbTest(shop, form.get("id"), { useB });
      return { ok: true, message: useB ? "Design B is now the widget's design" : "Test ended", tests: await getAbTests(shop) };
    }
    return { ok: false, message: "Unknown action." };
  } catch (error) {
    if (error instanceof AbTestError) return { ok: false, message: error.message };
    console.error("[ab-tests]", error);
    return { ok: false, message: "That didn't work. Please try again." };
  }
}

export function loader() {
  return new Response(null, { status: 405 });
}
