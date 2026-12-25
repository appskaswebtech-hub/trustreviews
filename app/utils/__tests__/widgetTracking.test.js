// @vitest-environment jsdom
/* eslint-env node */
/* eslint-env browser */
/* global globalThis */
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { createFakeDb } from "./fakeDb";

const fakeDb = createFakeDb();
const graphql = vi.fn();
const access = { value: true };
vi.mock("../../db.server", () => ({ default: fakeDb }));
vi.mock("../../shopify.server", () => ({
  authenticate: { admin: vi.fn(async () => ({ session: { shop: "demo.myshopify.com" }, admin: { graphql } })) },
}));
vi.mock("../planGuard.server", () => ({ hasAdvancedAccess: vi.fn(async () => access.value) }));

const { recordWidgetEvents, getWidgetStats, WIDGET_LABELS, utcDay, recordWidgetSpeed, getWidgetSpeed, speedVerdict } = await import("../widgetStats.server");
const analyticsRoute = await import("../../routes/app.analytics");

const DAY = 86400000;
const NOW = new Date("2026-12-24T15:00:00Z");

beforeEach(() => {
  fakeDb._reset();
  access.value = true;
  graphql.mockReset();
  graphql.mockImplementation(async () => new Response(JSON.stringify({ data: { nodes: [] } })));
});

describe("saving counts", () => {
  it("adds views and clicks per widget and day, ignoring anything unknown", async () => {
    await recordWidgetEvents("demo.myshopify.com", [
      ["product_reviews", "v"], ["product_reviews", "c"], ["cards_carousel", "v"],
      ["made_up_widget", "v"], ["product_reviews", "x"], "junk", [42, "v"],
    ], NOW);
    await recordWidgetEvents("demo.myshopify.com", [["product_reviews", "v"]], new Date(NOW.getTime() + 3600000));
    await recordWidgetEvents("demo.myshopify.com", [["product_reviews", "v"]], new Date(NOW.getTime() + DAY));
    const rows = fakeDb.widgetStat._rows().map((r) => [r.widgetKey, r.day.toISOString().slice(0, 10), r.views, r.clicks]);
    expect(rows).toEqual([
      ["product_reviews", "2026-12-24", 2, 1],
      ["cards_carousel", "2026-12-24", 1, 0],
      ["product_reviews", "2026-12-25", 1, 0],
    ]);
  });

  it("caps one request, and never fails when the table isn't there yet", async () => {
    await recordWidgetEvents("demo.myshopify.com", Array.from({ length: 50 }, () => ["review_wall", "v"]), NOW);
    expect(fakeDb.widgetStat._rows()[0].views).toBe(5);
    expect(await recordWidgetEvents("demo.myshopify.com", "nope", NOW)).toEqual({ saved: 0 });
    vi.spyOn(fakeDb.widgetStat, "upsert").mockRejectedValueOnce(new Error("Table does not exist"));
    await expect(recordWidgetEvents("demo.myshopify.com", [["review_wall", "v"]], NOW)).resolves.toEqual({ saved: 0 });
  });
});

describe("speed", () => {
  it("adds up sampled page views and drops impossible numbers", async () => {
    await recordWidgetSpeed("demo.myshopify.com", { api: [300, 1500, -5, "x", 99999999], files: 3, bytes: 90 * 1024, ms: 120 }, NOW);
    await recordWidgetSpeed("demo.myshopify.com", { api: [500], files: 0, bytes: 5000, ms: 50 }, NOW);
    expect(await recordWidgetSpeed("demo.myshopify.com", { api: [], files: 0 }, NOW)).toEqual({ saved: false });
    expect(await recordWidgetSpeed("demo.myshopify.com", null, NOW)).toEqual({ saved: false });
    expect(fakeDb.widgetSpeed._rows()).toEqual([expect.objectContaining({
      samples: 2, apiCount: 3, apiMsTotal: 2300, apiSlow: 1, fileSamples: 1, bytesTotal: 90 * 1024, fileMsTotal: 120,
    })]);
    const speed = await getWidgetSpeed("demo.myshopify.com", { days: 7, now: NOW });
    expect(speed.current).toEqual({ samples: 2, requests: 3, avgApiMs: 767, slowShare: 33.3, avgKb: 90, avgFileMs: 120 });
    expect(speed.verdict).toBeNull(); // too few page views to judge
  });

  it("calls it fast, OK or slow only with enough page views", () => {
    const s = (avgApiMs, slowShare, samples = 50) => speedVerdict({ samples, avgApiMs, slowShare });
    expect(s(400, 2)).toBe("fast");
    expect(s(400, 10)).toBe("ok");
    expect(s(900, 3)).toBe("ok");
    expect(s(1500, 3)).toBe("slow");
    expect(s(700, 30)).toBe("slow");
    expect(s(400, 2, 19)).toBeNull();
  });
});

describe("reading counts", () => {
  it("compares this period with the one before, per widget, busiest first", async () => {
    const day = (n) => new Date(utcDay(NOW).getTime() - n * DAY);
    fakeDb.widgetStat._seed([
      { shop: "demo.myshopify.com", widgetKey: "product_reviews", day: day(0), views: 100, clicks: 10 },
      { shop: "demo.myshopify.com", widgetKey: "product_reviews", day: day(6), views: 100, clicks: 30 },
      { shop: "demo.myshopify.com", widgetKey: "product_reviews", day: day(7), views: 50, clicks: 5 }, // previous 7 days
      { shop: "demo.myshopify.com", widgetKey: "trust_medals", day: day(1), views: 300, clicks: 0 },
      { shop: "demo.myshopify.com", widgetKey: "review_wall", day: day(20), views: 9, clicks: 9 }, // too old
      { shop: "other.myshopify.com", widgetKey: "product_reviews", day: day(0), views: 999, clicks: 999 },
    ]);
    const stats = await getWidgetStats("demo.myshopify.com", { days: 7, now: NOW });
    expect(stats.widgets.map((w) => [w.label, w.views, w.clicks, w.clickRate, w.prevClickRate])).toEqual([
      ["Trust Badge", 300, 0, 0, null],
      ["Product page reviews", 200, 40, 20, 10],
    ]);
    expect(stats.totals).toMatchObject({ views: 500, clicks: 40, clickRate: 8, prevViews: 50 });
    expect(WIDGET_LABELS.cards_carousel).toBe("Review Cards Slider");
  });

  it("shows on the Analytics page, for the chosen range", async () => {
    fakeDb.widgetStat._seed([{ shop: "demo.myshopify.com", widgetKey: "homepage_reviews", day: utcDay(new Date()), views: 4, clicks: 1 }]);
    const page = await analyticsRoute.loader({ request: new Request("https://app.example.com/app/analytics?range=7") });
    expect(page.widgetStats.widgets).toEqual([expect.objectContaining({ label: "Homepage Reviews", views: 4, clicks: 1, clickRate: 25 })]);
    expect(page.widgetSpeed).toMatchObject({ available: true, verdict: null, current: { samples: 0 } });
    expect(page.speedMinSamples).toBe(20);
  });
});

// ── Storefront script ──────────────────────────────────────────────────────
const SCRIPT = readFileSync(resolve(process.cwd(), "extensions/product-review/assets/tr-track.js"), "utf8");
let observers = [];
class FakeObserver {
  constructor(cb) { this.cb = cb; this.els = new Set(); observers.push(this); }
  observe(el) { this.els.add(el); }
  unobserve(el) { this.els.delete(el); }
}
const show = (el, height = 600, visible = 400) => {
  for (const o of observers) {
    if (o.els.has(el)) o.cb([{ isIntersecting: true, target: el, boundingClientRect: { height }, intersectionRect: { height: visible } }]);
  }
};
const sentEvents = () => window.fetch.mock.calls.flatMap(([url, opts]) => {
  expect(url).toBe("/apps/review");
  const body = JSON.parse(opts.body);
  expect(body.type).toBe("track");
  return body.events;
});

describe("tr-track.js on the storefront", () => {
  beforeAll(() => {
    vi.useFakeTimers();
    globalThis.IntersectionObserver = FakeObserver;
    window.IntersectionObserver = FakeObserver;
    window.fetch = vi.fn(() => Promise.resolve({ ok: true }));
    vi.spyOn(Math, "random").mockReturnValue(0.5); // not one of the 1-in-10 speed samples
  });

  it("does nothing in the Theme Editor", () => {
    window.Shopify = { designMode: true };
    document.body.innerHTML = '<div data-tr-track="product_reviews"><button>Write</button></div>';
    (0, eval)(SCRIPT);
    document.querySelector("button").click();
    vi.advanceTimersByTime(10000);
    expect(observers).toHaveLength(0);
    expect(window.fetch).not.toHaveBeenCalled();
  });

  it("counts one view when a widget is really on screen and one click, then sends them together", () => {
    delete window.__trTrack;
    window.Shopify = {};
    document.body.innerHTML = [
      '<div id="a" data-tr-track="product_reviews"><p>text</p><button id="more">More</button><a id="link" href="#">x</a></div>',
      '<div id="b" data-tr-track="auto"><button id="b-btn">Next</button></div>',
      '<div id="c" data-tr-track="trust_medals"></div>',
    ].join("");
    (0, eval)(SCRIPT);
    const a = document.getElementById("a");
    show(a, 1200, 100); // only 100px showing: not yet
    show(document.getElementById("c"), 0, 0); // hidden badge
    show(a, 1200, 300);
    show(a, 1200, 900); // already counted
    document.querySelector("#a p").click(); // plain text: not a click on anything
    document.getElementById("more").click();
    document.getElementById("link").click(); // second click: not counted again
    document.getElementById("b-btn").click(); // widget doesn't know its key yet
    expect(window.fetch).not.toHaveBeenCalled(); // batched
    vi.advanceTimersByTime(2000);
    expect(sentEvents()).toEqual([["product_reviews", "v"], ["product_reviews", "c"]]);
  });

  it("waits for a Showcase block to learn its widget, and sends on leaving the page", () => {
    window.fetch.mockClear();
    const b = document.getElementById("b");
    show(b);
    b.setAttribute("data-tr-track", "cards_carousel"); // reviews-widget.js resolved 'auto'
    b.setAttribute("data-tr-ab", "7:b"); // and this shopper is in design B of test 7
    vi.advanceTimersByTime(1500); // re-checks
    show(b);
    window.dispatchEvent(new Event("pagehide"));
    expect(sentEvents()).toEqual([["cards_carousel", "v", 7, "b"]]);
  });

  it("respects a shopper who declined analytics", () => {
    window.fetch.mockClear();
    window.Shopify = { customerPrivacy: { analyticsProcessingAllowed: () => false } };
    document.body.insertAdjacentHTML("beforeend", '<div id="d" data-tr-track="review_wall"><button id="d-btn">x</button></div>');
    vi.advanceTimersByTime(6000); // later scan picks the new widget up
    show(document.getElementById("d"));
    document.getElementById("d-btn").click();
    vi.advanceTimersByTime(5000);
    expect(window.fetch).not.toHaveBeenCalled();
  });

  it("on a sampled page view, reports only this app's own requests and files", () => {
    window.fetch.mockClear();
    window.Shopify = {};
    delete window.__trTrack;
    Math.random.mockReturnValue(0.05);
    Object.defineProperty(document, "currentScript", { configurable: true, value: { src: "https://cdn.shopify.com/extensions/abc/1.2/assets/tr-track.js" } });
    window.performance.getEntriesByType = () => [
      { name: "https://shop.example.com/apps/review?productId=1", duration: 412.4 },
      { name: "https://cdn.shopify.com/extensions/abc/1.2/assets/review.js?v=3", encodedBodySize: 40000, startTime: 100, responseEnd: 180 },
      { name: "https://cdn.shopify.com/extensions/abc/1.2/assets/review.css", encodedBodySize: 8000, startTime: 100, responseEnd: 150 },
      { name: "https://cdn.shopify.com/extensions/OTHER-APP/assets/widget.js", encodedBodySize: 999999, startTime: 0, responseEnd: 5000 },
      { name: "https://shop.example.com/cdn/shop/t/1/assets/theme.js", encodedBodySize: 500000, startTime: 0, responseEnd: 900 },
    ];
    (0, eval)(SCRIPT);
    vi.advanceTimersByTime(5000);
    const bodies = window.fetch.mock.calls.map(([, o]) => JSON.parse(o.body)).filter((b) => b.type === "speed");
    expect(bodies).toEqual([{ type: "speed", api: [412], files: 2, bytes: 48000, ms: 80 }]);
    window.dispatchEvent(new Event("pagehide"));
    expect(window.fetch.mock.calls.map(([, o]) => JSON.parse(o.body)).filter((b) => b.type === "speed")).toHaveLength(1); // once per page
  });
});
