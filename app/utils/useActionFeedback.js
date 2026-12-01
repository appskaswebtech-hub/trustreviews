// app/utils/useActionFeedback.js
// One place that turns the result of a route action into Shopify-style
// feedback (BFS 4.1.1): a success toast, or a dismissible red banner on error.
//
//   const fetcher = useFetcher();
//   useActionFeedback(fetcher.data, { success: "Coupon saved" });
//
//   const actionData = useActionData();            // for useSubmit() forms
//   useActionFeedback(actionData, { success: "Template saved" });
//
// A result counts as a failure when it carries `error`, or `ok: false`, or
// `success: false`. Anything else is a success; if the action returned a
// `message` it is shown instead of the default text. Actions that hand back
// extra data for the page (e.g. a connect URL) can pass `silent` to skip the
// toast for a given result.
import { useEffect } from "react";
import { notify } from "./dialogs";

export function useActionFeedback(result, { success = "Changes saved", error = "Something went wrong. Please try again.", silent } = {}) {
  useEffect(() => {
    if (!result || typeof result !== "object") return;
    if (typeof silent === "function" ? silent(result) : false) return;
    const failed = Boolean(result.error) || result.ok === false || result.success === false;
    if (failed) {
      const text = typeof result.error === "string" ? result.error : result.message;
      notify(text || error, { isError: true });
    } else {
      notify(typeof result.message === "string" && result.message ? result.message : success);
    }
    // Only a new result object should fire feedback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);
}
