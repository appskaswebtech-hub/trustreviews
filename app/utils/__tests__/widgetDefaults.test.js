/* eslint-env node */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createFakeDb } from "./fakeDb";

const fakeDb = createFakeDb();
vi.mock("../../db.server", () => ({ default: fakeDb }));
vi.mock("../../shopify.server", () => ({
  authenticate: {
    admin: vi.fn(async () => ({ session: { shop: "demo.myshopify.com" }, admin: {} })),
    public: { appProxy: vi.fn(async () => ({ session: { shop: "demo.myshopify.com" } })) },
  },
}));
vi.mock("../planGuard.server", () => ({ hasAdvancedAccess: vi.fn(async () => true) }));

const proxy = await import("../../routes/api.review");
const { KEY_DEFAULTS } = await import("../widgetKeyDefaults");

const SHOP = "demo.myshopify.com";
const load = async (key) =>
  (await proxy.loader({ request: new Request(`https://app.example.com/api/review?shop=${SHOP}&type=widget-defaults&widgetKey=${key}&locale=en`) })).json();

beforeEach(() => {
  fakeDb._reset();
  fakeDb.store._seed([{ id: 1, shop: SHOP, language: "en" }]);
});

describe("storefront widget design when the shop never saved the widget", () => {
  it("every showcase widget gets its own design, not the generic dark grid", async () => {
    for (const [key, d] of Object.entries(KEY_DEFAULTS)) {
      const res = await load(key);
      expect(res.settings.defaultStyle, key).toBe(d.defaultStyle);
    }
  });

  it("one review at a time shows one column; pop-ups show their button", async () => {
    expect((await load("single_review")).settings.columns).toBe(1);
    expect((await load("popup_reviews")).settings.popupEnabled).toBe(true);
  });

  it("a saved design is kept", async () => {
    fakeDb.widget._seed([{ shop: SHOP, widgetKey: "single_review", defaultStyle: "dark_grid", columns: 3 }]);
    const res = await load("single_review");
    expect(res.settings.defaultStyle).toBe("dark_grid");
    expect(res.settings.columns).toBe(3);
  });
});
