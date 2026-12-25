/* eslint-env node */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createFakeDb } from "./fakeDb";

const fakeDb = createFakeDb();
const access = { value: true };
const graphql = vi.fn();

vi.mock("../../db.server", () => ({ default: fakeDb }));
vi.mock("../../shopify.server", () => ({
  authenticate: { admin: vi.fn(async () => ({ session: { shop: "demo.myshopify.com" }, admin: { graphql } })) },
}));
vi.mock("../planGuard.server", () => ({ hasAdvancedAccess: vi.fn(async () => access.value) }));

const route = await import("../../routes/app.export-analytics");
const { toCSV, toCSVCell } = await import("../csv");

const get = (qs) => route.loader({ request: new Request(`https://app.example.com/app/export-analytics${qs}`) });
const daysAgo = (n) => new Date(Date.now() - n * 86400000);
// Simple CSV parser for the test (quoted cells, "" escapes).
const parse = (text) => text.trim().split("\n").map((line) => [...line.matchAll(/"((?:[^"]|"")*)"/g)].map((m) => m[1].replace(/""/g, '"')));

beforeEach(() => {
  fakeDb._reset();
  access.value = true;
  graphql.mockReset();
  graphql.mockImplementation(async () => new Response(JSON.stringify({
    data: { nodes: [{ id: "gid://shopify/Product/111", title: "=HYPERLINK(\"http://evil\")" }, { id: "gid://shopify/Product/222", title: "Mug, \"large\"" }] },
  })));
  fakeDb.store._seed([{ id: 1, shop: "demo.myshopify.com" }]);
  fakeDb.product._seed([{ id: 10, storeId: 1, shopifyProductId: "111" }, { id: 11, storeId: 1, shopifyProductId: "222" }]);
  fakeDb.review._seed([
    { storeId: 1, productId: 10, rating: 5, status: "approved", reply: "Thanks", createdAt: daysAgo(1) },
    { storeId: 1, productId: 10, rating: 3, status: "approved", createdAt: daysAgo(1) },
    { storeId: 1, productId: 11, rating: 1, status: "approved", source: "imported", createdAt: daysAgo(2) },
    { storeId: 1, productId: 10, rating: 2, status: "approved", createdAt: daysAgo(40) }, // previous period
  ]);
});

describe("CSV helpers", () => {
  it("quotes cells and defuses spreadsheet formulas", () => {
    expect(toCSVCell('say "hi"')).toBe('"say ""hi"""');
    expect(toCSVCell("=1+1")).toBe(`"'=1+1"`);
    expect(toCSVCell("-5")).toBe('"-5"');
    expect(toCSVCell(null)).toBe('""');
    expect(toCSV([["a", "b"], [1, 2]])).toBe('"a","b"\n"1","2"\n');
  });
});

describe("analytics export", () => {
  it("is Advanced-only", async () => {
    access.value = false;
    const res = await get("?type=daily");
    expect(res.status).toBe(403);
  });

  it("exports the daily figures with the previous period, newest day last", async () => {
    const res = await get("?type=daily&range=7");
    expect(res.headers.get("Content-Type")).toContain("text/csv");
    expect(res.headers.get("Content-Disposition")).toContain('filename="analytics-daily-last-7-days.csv"');
    const rows = parse(await res.text());
    expect(rows[0][0]).toBe("Date");
    expect(rows[0]).toContain("Previous period: reviews collected");
    expect(rows).toHaveLength(8); // header + 7 days
    const yesterday = rows.find((r) => r[0] === daysAgo(1).toISOString().slice(0, 10));
    expect(yesterday.slice(1, 5)).toEqual(["2", "4", "50", "0"]); // 2 reviews, avg 4, 50% replied, 0% media
    expect(rows.slice(1).reduce((s, r) => s + Number(r[1]), 0)).toBe(3);
  });

  it("uses weeks for 12 months and keeps the page's filters", async () => {
    const rows = parse(await (await get("?type=daily&range=365&rating=low")).text());
    expect(rows[0].slice(0, 2)).toEqual(["Week starting", "Week ending"]);
    expect(rows.slice(1).reduce((s, r) => s + Number(r[2]), 0)).toBe(3); // 3-, 1- and 2-star reviews
  });

  it("exports every product with its rating trend and safe titles", async () => {
    const res = await get("?type=products");
    expect(res.headers.get("Content-Disposition")).toContain("analytics-products-last-30-days.csv");
    const rows = parse(await res.text());
    expect(rows[0]).toEqual([
      "Product", "Shopify product ID", "Reviews", "Average rating", "1-2 star reviews",
      "Previous period: reviews", "Previous period: average rating", "Rating change",
    ]);
    expect(rows[1]).toEqual([`'=HYPERLINK("http://evil")`, "111", "2", "4", "0", "1", "2", "2"]);
    expect(rows[2]).toEqual(['Mug, "large"', "222", "1", "1", "1", "0", "", ""]);
  });

  it("filters to one product and survives Shopify being down", async () => {
    graphql.mockImplementation(async () => { throw new Error("down"); });
    const rows = parse(await (await get("?type=products&product=11")).text());
    expect(rows).toHaveLength(2);
    expect(rows[1].slice(0, 3)).toEqual(["Product title unavailable", "222", "1"]);
  });
});

describe("reviews export (shared CSV helper)", () => {
  it("still downloads reviews.csv with formulas defused", async () => {
    graphql.mockImplementation(async () => new Response(JSON.stringify({ data: { product: { title: "Classic Tee" } } })));
    fakeDb.review._rows()[0].product = { shopifyProductId: "111" };
    fakeDb.review._rows()[0].customer = "=cmd()";
    const { loader } = await import("../../routes/app.export-reviews");
    const res = await loader({ request: new Request("https://app.example.com/app/export-reviews?scope=all") });
    expect(res.headers.get("Content-Disposition")).toContain('filename="reviews.csv"');
    const rows = parse(await res.text());
    expect(rows[0].slice(0, 3)).toEqual(["Customer", "Email", "Product"]);
    expect(rows).toHaveLength(5);
    expect(rows.flat()).toContain("'=cmd()");
  });
});
