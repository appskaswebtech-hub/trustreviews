// @vitest-environment jsdom
// Customer Quotes Slider (trl_quote_cards) and the heading / subheading that
// My Custom Design passes to app widgets.
import { test, expect, vi, beforeAll } from "vitest";
import fs from "node:fs";
import { KEY_DEFAULTS, unsavedWidgetSettings } from "../widgetKeyDefaults";
import { WIDGET_BLOCKS, BLOCK_DEFS } from "../builderBlocks";
import { WIDGETS } from "../widgetCatalog";

const read = (f) => fs.readFileSync(`extensions/product-review/${f}`, "utf8");
const flush = () => new Promise((r) => setTimeout(r, 30));

beforeAll(() => {
  window.HTMLElement.prototype.getClientRects = function () { return [{}]; };
  window.eval(read("assets/trust-layouts.js"));
});

const reviews = [
  { rating: 5, text: "Quality feels <b>great</b>", name: "jordan M.", date: "2026-01-02", verified: true },
  { rating: 4, text: "Voted on the drop", name: "Priya S.", date: "2026-01-03", verified: false },
];

test("layout draws eyebrow, heading and quote cards", () => {
  const out = document.createElement("div");
  document.body.appendChild(out);
  const ok = window.TrustLayouts.mount(out, {
    layout: "quote_cards", reviews, heading: "What They're Saying", subheading: "Real customers",
    showDate: false, colors: { heading: "#020812", accent: "#000000" },
  });
  expect(ok).toBe(true);
  expect(out.querySelector(".trl-qc-eyebrow").textContent).toBe("Real customers");
  expect(out.querySelector("h2.trl-qc-heading").textContent).toBe("What They're Saying");
  const cards = out.querySelectorAll(".trl-qc-card");
  expect(cards).toHaveLength(2);
  // Review text is text, never HTML.
  expect(cards[0].querySelector(".trl-qc-text").textContent).toBe("\u201CQuality feels <b>great</b>\u201D");
  expect(cards[0].querySelector("b")).toBeNull();
  expect(cards[0].querySelector(".trl-qc-avatar").textContent).toBe("J");
  expect(cards[0].querySelector(".trl-qc-name").textContent).toBe("jordan M.");
  // "Verified Buyer" only on verified reviews.
  expect(cards[0].querySelector(".trl-qc-sub").textContent).toBe("Verified Buyer");
  expect(cards[1].querySelector(".trl-qc-sub")).toBeNull();
  expect(out.querySelectorAll(".trl-qc .trl-arrow")).toHaveLength(2);
  expect(out.querySelector(".trl").style.getPropertyValue("--trl-heading")).toBe("#020812");
});

test("no eyebrow or heading when both are empty; one review has no arrows", () => {
  const out = document.createElement("div");
  window.TrustLayouts.mount(out, { layout: "quote_cards", reviews: reviews.slice(0, 1) });
  expect(out.querySelector(".trl-qc-eyebrow")).toBeNull();
  expect(out.querySelector(".trl-qc-heading")).toBeNull();
  expect(out.querySelectorAll(".trl-arrow")).toHaveLength(0);
});

test("widget is registered everywhere it needs to be", () => {
  expect(KEY_DEFAULTS.quote_cards_slider.defaultStyle).toBe("trl_quote_cards");
  expect(unsavedWidgetSettings("quote_cards_slider")).toMatchObject({ defaultStyle: "trl_quote_cards", backgroundColor: "#F2F0E6" });
  expect(unsavedWidgetSettings("cards_carousel")).not.toHaveProperty("backgroundColor");
  expect(WIDGET_BLOCKS.some((w) => w.key === "quote_cards_slider")).toBe(true);
  // Shown through the shared "Reviews Showcase" block: an extension may hold at most 30 blocks.
  expect(WIDGETS.some((w) => w.key === "quote_cards_slider" && w.blockHandle === "reviews-widget")).toBe(true);
  expect(read("blocks/reviews-widget.liquid")).toContain('"value": "quote_cards_slider"');
  expect(read("blocks/reviews-widget.liquid")).toContain('"id": "subheading"');
  expect(fs.readdirSync("extensions/product-review/blocks").filter((f) => f.endsWith(".liquid")).length).toBeLessThanOrEqual(30);
  expect(BLOCK_DEFS.widget.props.map((p) => p.key)).toEqual(["widgetKey", "subheading", "heading"]);
  expect(fs.existsSync("public/images/Customer Quotes Slider.svg")).toBe(true);
});

// The storefront script end to end: block heading + subheading reach the layout.
async function runWidget({ widgetKey, style, heading, subheading }) {
  document.body.innerHTML =
    `<div class="trust-reviews-widget" data-shop="s.myshopify.com" data-product-id="" data-block-id="b1" data-widget-key="${widgetKey}" data-subheading="${subheading}">` +
    `<h2 class="trust-reviews__heading">${heading}</h2><div class="trust-reviews__loading">Loading</div><div class="trust-reviews__container"></div></div>`;
  window.__trustReviewsWidget = undefined;
  global.fetch = vi.fn(async (u) => ({
    ok: true,
    json: async () => (String(u).includes("widget-defaults")
      ? { settings: { defaultStyle: style, headingColor: "#020812" }, widgetKey }
      : { reviews: [{ id: 1, rating: 5, comment: "Love it", customer: "Devon R.", isVerified: true, createdAt: "2026-01-01" }], total: 1, averageRating: 5 }),
  }));
  window.eval(read("assets/reviews-widget.js"));
  for (let i = 0; i < 5; i++) await flush();
}

test("Customer Quotes Slider on the store uses the block's heading and subheading", async () => {
  await runWidget({ widgetKey: "quote_cards_slider", style: "trl_quote_cards", heading: "What They're Saying", subheading: "Real customers" });
  expect(document.querySelector(".trl-qc-eyebrow")?.textContent).toBe("Real customers");
  expect(document.querySelector(".trl-qc-heading")?.textContent).toBe("What They're Saying");
  expect(document.querySelector(".trust-reviews__heading").style.display).toBe("none");
  expect(document.querySelector(".trl-qc-sub")?.textContent).toBe("Verified Buyer");
});

test("other widgets show the subheading as a small line above their heading", async () => {
  await runWidget({ widgetKey: "cards_carousel", style: "trl_slider", heading: "Our fans", subheading: "Real customers" });
  const sub = document.querySelector(".trust-reviews__subheading");
  expect(sub?.textContent).toBe("Real customers");
  expect(sub.nextElementSibling.className).toBe("trust-reviews__heading");
  expect(document.querySelector(".trust-reviews__heading").textContent).toBe("Our fans");
});

test("My Custom Design passes the typed heading and subheading to the widget", () => {
  const src = read("assets/custom-template.js");
  expect(src).toContain("data-subheading=\"' + escapeHTML(String(st.subheading || '').trim())");
  expect(src).toContain("'<h2 class=\"trust-reviews__heading\">' + escapeHTML(String(st.heading || '').trim()) + '</h2>");
});
