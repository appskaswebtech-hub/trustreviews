// POST /app/feedback — used by components/AppFeedbackModal.jsx.
// intent=shown   → counts a showing; { show } says whether it may open
// intent=dismiss → closed with the X: hidden for the rest of the day
// intent=submit  → saves rating + message in AppFeedback
import { authenticate } from "../shopify.server";
import { markFeedbackShown, dismissFeedback, submitFeedback } from "../utils/appFeedback.server";

export const action = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  const intent = String(form.get("intent") || "");

  try {
    if (intent === "shown") {
      return Response.json({ show: await markFeedbackShown(session.shop) });
    }
    if (intent === "dismiss") {
      await dismissFeedback(session.shop);
      return Response.json({ ok: true });
    }
    if (intent === "submit") {
      const error = await submitFeedback(session.shop, form.get("rating"), form.get("message"));
      return error ? Response.json({ ok: false, error }, { status: 400 }) : Response.json({ ok: true });
    }
    return Response.json({ ok: false, error: "Unknown request" }, { status: 400 });
  } catch (e) {
    console.error("[app feedback] action failed:", e.message);
    return Response.json({ ok: false, show: false, error: "Something went wrong. Please try again." }, { status: 500 });
  }
};

export const loader = () => new Response(null, { status: 405 });
