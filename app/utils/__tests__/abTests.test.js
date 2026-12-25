/* eslint-env node */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { createFakeDb } from "./fakeDb";

const fakeDb = createFakeDb();
const access = { value: true };
vi.mock("../../db.server", () => ({ default: fakeDb }));
vi.mock("../../shopify.server", () => ({
  authenticate: {
    admin: vi.fn(async () => ({ session: { shop: "demo.myshopify.com" }, admin: {} })),
    public: { appProxy: vi.fn(async () => ({ session: { shop: "demo.myshopify.com" } })) },
  },
}));
vi.mock("../planGuard.server", () => ({ hasAdvancedAccess: vi.fn(async () => access.value) }));

const { compareArms } = await import("../abTests");
const { startAbTest, endAbTest, getAbTests, storefrontAbTest, AbTestError } = await import("../abTests.server");
const { recordWidgetEvents } = await import("../widgetStats.server");
const route = await import("../../routes/app.ab-tests");
const proxy = await import("../../routes/api.review");

const SHOP = "demo.myshopify.com";
beforeEach(() => {
  fakeDb._reset();
  access.value = true;
  fakeDb.store._seed([{ id: 1, shop: SHOP, language: "en" }]);
  fakeDb.widget._seed([
    { shop: SHOP, widgetKey: "cards_carousel", defaultStyle: "slider" },
    { shop: SHOP, widgetKey: "reviews_grid", defaultStyle: "minimal_grid" },
    { shop: SHOP, widgetKey: "classic_list", defaultStyle: "classic_list" },
    { shop: SHOP, widgetKey: "review_snippets", defaultStyle: "snippet_rotator" },
    { shop: SHOP, widgetKey: "popup_reviews", defaultStyle: "popup" }, // can't be tested
    { shop: "other.myshopify.com", widgetKey: "cards_carousel", defaultStyle: "slider" },
  ]);
});

describe("which design wins", () => {
  it("waits for enough views, then needs 95% confidence", () => {
    expect(compareArms({ viewsA: 99, clicksA: 10, viewsB: 500, clicksB: 90 }).verdict).toBe("early");
    const b = compareArms({ viewsA: 1000, clicksA: 50, viewsB: 1000, clicksB: 90 });
    expect(b).toMatchObject({ verdict: "b", rateA: 5, rateB: 9, lift: 80 });
    expect(b.confidence).toBeGreaterThan(99);
    expect(compareArms({ viewsA: 1000, clicksA: 90, viewsB: 1000, clicksB: 50 }).verdict).toBe("a");
    expect(compareArms({ viewsA: 1000, clicksA: 50, viewsB: 1000, clicksB: 56 }).verdict).toBe("none");
    expect(compareArms({ viewsA: 200, clicksA: 0, viewsB: 200, clicksB: 0 }).verdict).toBe("none");
  });
});

describe("starting and ending tests", () => {
  it("starts from the widget's saved design and refuses bad setups", async () => {
    const t = await startAbTest(SHOP, "cards_carousel", "masonry_wall");
    expect(t).toMatchObject({ widgetKey: "cards_carousel", styleA: "slider", styleB: "masonry_wall", status: "running" });
    await expect(startAbTest(SHOP, "cards_carousel", "editorial")).rejects.toThrow("already has a test");
    await expect(startAbTest(SHOP, "reviews_grid", "minimal_grid")).rejects.toThrow("must be different");
    await expect(startAbTest(SHOP, "popup_reviews", "slider")).rejects.toThrow("can't be tested");
    await expect(startAbTest(SHOP, "reviews_grid", "insta_stories")).rejects.toThrow("Choose a design");
    await expect(startAbTest(SHOP, "single_review", "slider")).rejects.toThrow("save it once");
    await startAbTest(SHOP, "reviews_grid", "slider");
    await startAbTest(SHOP, "classic_list", "slider");
    await expect(startAbTest(SHOP, "review_snippets", "slider")).rejects.toBeInstanceOf(AbTestError); // 3 running
  });

  it("ending with design B saves it on the widget; keeping A changes nothing", async () => {
    const t1 = await startAbTest(SHOP, "cards_carousel", "masonry_wall");
    const t2 = await startAbTest(SHOP, "reviews_grid", "slider");
    await endAbTest(SHOP, t1.id, { useB: true });
    await endAbTest(SHOP, t2.id, { useB: false });
    const style = (k) => fakeDb.widget._rows().find((w) => w.shop === SHOP && w.widgetKey === k).defaultStyle;
    expect(style("cards_carousel")).toBe("masonry_wall");
    expect(style("reviews_grid")).toBe("minimal_grid");
    expect(fakeDb.widget._rows().find((w) => w.shop !== SHOP).defaultStyle).toBe("slider"); // other store untouched
    await expect(endAbTest(SHOP, t1.id)).rejects.toThrow("already ended");
    await expect(endAbTest("other.myshopify.com", t2.id)).rejects.toThrow("already ended");
    const list = await getAbTests(SHOP);
    expect(list.running).toEqual([]);
    expect(list.ended.map((t) => [t.widgetKey, t.winner])).toEqual(expect.arrayContaining([["cards_carousel", "b"], ["reviews_grid", "a"]]));
  });
});

describe("storefront", () => {
  it("tells the widget about a running test only while design A is still saved", async () => {
    const t = await startAbTest(SHOP, "cards_carousel", "masonry_wall");
    expect(await storefrontAbTest(SHOP, "cards_carousel", "slider")).toEqual({ id: t.id, styleB: "masonry_wall" });
    expect(await storefrontAbTest(SHOP, "cards_carousel", "editorial")).toBeNull(); // design changed: paused
    expect(await storefrontAbTest("other.myshopify.com", "cards_carousel", "slider")).toBeNull();
    fakeDb.widget._rows().find((w) => w.shop === SHOP && w.widgetKey === "cards_carousel").defaultStyle = "editorial";
    expect((await getAbTests(SHOP)).running[0].paused).toBe(true);
  });

  it("widget settings carry the test for Advanced stores only", async () => {
    const t = await startAbTest(SHOP, "cards_carousel", "masonry_wall");
    const load = async () => (await proxy.loader({ request: new Request(`https://app.example.com/api/review?shop=${SHOP}&type=widget-defaults&widgetKey=cards_carousel&locale=en`) })).json();
    expect((await load()).abTest).toEqual({ id: t.id, styleB: "masonry_wall" });
    access.value = false;
    expect((await load()).abTest).toBeUndefined();
  });

  it("counts views and clicks per design, only for this store's running test", async () => {
    const t = await startAbTest(SHOP, "cards_carousel", "masonry_wall");
    await recordWidgetEvents(SHOP, [["cards_carousel", "v", t.id, "a"], ["cards_carousel", "v", t.id, "b"], ["cards_carousel", "c", t.id, "b"], ["cards_carousel", "v", t.id, "z"]]);
    await recordWidgetEvents("other.myshopify.com", [["cards_carousel", "v", t.id, "a"]]);
    let row = fakeDb.widgetAbTest._rows()[0];
    expect([row.viewsA, row.clicksA, row.viewsB, row.clicksB]).toEqual([1, 0, 1, 1]);
    expect(fakeDb.widgetStat._rows()[0]).toMatchObject({ views: 3, clicks: 1 }); // normal counts too
    await endAbTest(SHOP, t.id);
    await recordWidgetEvents(SHOP, [["cards_carousel", "v", t.id, "a"]]);
    row = fakeDb.widgetAbTest._rows()[0];
    expect(row.viewsA).toBe(1); // ended: no longer counted
  });

  it("keeps each shopper in one group, and leaves out shoppers who declined analytics", () => {
    const code = readFileSync(resolve(process.cwd(), "extensions/product-review/assets/reviews-widget.js"), "utf8");
    const src = code.match(/function trAbArm\(id\)\{[\s\S]*?\r?\n {2}\}\r?\n/)[0];
    const store = new Map();
    const window = {
      Shopify: {},
      localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    };
    const trAbArm = new Function("window", `${src}; return trAbArm;`)(window);
    const first = trAbArm(5);
    expect(["a", "b"]).toContain(first);
    expect(Array.from({ length: 20 }, () => trAbArm(5)).every((v) => v === first)).toBe(true);
    const arms = new Set(Array.from({ length: 40 }, (_, i) => trAbArm(100 + i)));
    expect(arms).toEqual(new Set(["a", "b"]));
    window.Shopify.customerPrivacy = { analyticsProcessingAllowed: () => false };
    expect(trAbArm(999)).toBeNull();
  });
});

describe("POST /app/ab-tests", () => {
  const post = (fields) => {
    const body = new FormData();
    for (const [k, v] of Object.entries(fields)) body.append(k, v);
    return route.action({ request: new Request("https://app.example.com/app/ab-tests", { method: "POST", body }) });
  };

  it("is Advanced-only", async () => {
    access.value = false;
    expect(await post({ intent: "start", widgetKey: "cards_carousel", styleB: "masonry_wall" })).toEqual({ ok: false, message: "Design tests are part of the Advanced plan." });
    expect(fakeDb.widgetAbTest._rows()).toHaveLength(0);
  });

  it("starts and ends a test, and explains problems", async () => {
    const started = await post({ intent: "start", widgetKey: "cards_carousel", styleB: "masonry_wall" });
    expect(started).toMatchObject({ ok: true, message: "Test started" });
    expect(started.tests.running[0]).toMatchObject({ widgetLabel: "Review Cards Slider", styleALabel: "Slider", styleBLabel: "Masonry Wall" });
    expect(await post({ intent: "start", widgetKey: "cards_carousel", styleB: "editorial" })).toEqual({ ok: false, message: "This widget already has a test running." });
    const ended = await post({ intent: "end", id: String(started.tests.running[0].id), useB: "1" });
    expect(ended).toMatchObject({ ok: true, message: "Design B is now the widget's design" });
  });
});
