// app/utils/setupSteps.js
// Dashboard setup guide. `facts` come from getSetupFacts (server), `theme`
// from /app/theme-status (browser). Each step's `state` is "done", "todo",
// "checking" (theme not loaded yet) or "unknown" (theme could not be read).
function themeState(theme, test) {
  if (!theme) return "checking";
  if (!theme.readable) return "unknown";
  return test(theme) ? "done" : "todo";
}

export function buildSetupSteps(facts, theme) {
  return [
    { key: "embed", title: "Enable the app embed", state: themeState(theme, (t) => Boolean(t.embedOn)) },
    { key: "reviews", title: "Import or collect your first review", state: facts?.hasReviews ? "done" : "todo" },
    { key: "widget", title: "Add a review widget to your theme", state: themeState(theme, (t) => (t.widgets || []).some((w) => w.active)) },
    { key: "customize", title: "Customize how reviews look", state: facts?.customized ? "done" : "todo" },
    { key: "reply", title: "Reply to a customer review", state: facts?.hasReply ? "done" : "todo" },
  ];
}
