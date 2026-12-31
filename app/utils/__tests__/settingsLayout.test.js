import { describe, it, expect } from "vitest";
import { isSettingsPath, settingsLinkFor, SETTINGS_SECTIONS } from "../../components/SettingsLayout";

describe("Settings menu", () => {
  it("puts every page that left the sidebar under Settings", () => {
    const pages = SETTINGS_SECTIONS.flatMap((s) => s.links.map((l) => l.to));
    expect(pages).toEqual(expect.arrayContaining([
      "/app/collect-reviews", "/app/review-requests", "/app/review-coupon", "/app/review-groups",
      "/app/store-sync", "/app/integrations", "/app/custom-code", "/app/api-access", "/app/billing",
    ]));
  });

  it("highlights the right item, including sub-pages, and leaves other pages alone", () => {
    expect(settingsLinkFor("/app/integrations/openai")).toBe("/app/integrations");
    expect(settingsLinkFor("/app/billing/")).toBe("/app/billing");
    expect(isSettingsPath("/app/settings")).toBe(true);
    for (const path of ["/app", "/app/analytics", "/app/widgets/qa", "/app/reviews/5", "/app/billing-x"]) {
      expect(isSettingsPath(path)).toBe(false);
    }
  });
});

describe("Settings in the sidebar", () => {
  it("opens a page with the settings menu, not a standalone one", async () => {
    const { FIRST_SETTINGS_PAGE } = await import("../../routes/app.settings");
    const { isSettingsPath } = await import("../../components/SettingsLayout");
    expect(FIRST_SETTINGS_PAGE).toBe("/app/widgets");
    expect(isSettingsPath(FIRST_SETTINGS_PAGE)).toBe(true);
    expect(isSettingsPath("/app/collect-reviews")).toBe(false);
  });

  it("shows the whole Widgets page first inside Settings, but not the widget sub-pages", () => {
    expect(SETTINGS_SECTIONS[0].links[0]).toMatchObject({ to: "/app/widgets" });
    expect(settingsLinkFor("/app/widgets")).toBe("/app/widgets");
    expect(isSettingsPath("/app/widgets/qa")).toBe(false);
  });
});
