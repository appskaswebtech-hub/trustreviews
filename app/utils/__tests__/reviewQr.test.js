/* eslint-env node */
import { describe, it, expect, beforeEach, vi } from "vitest";
import QRCode from "qrcode";

const graphql = vi.fn();
const access = { value: true };
vi.mock("../planGuard.server", () => ({ hasAdvancedAccess: vi.fn(async () => access.value) }));
vi.mock("../../shopify.server", () => ({
  authenticate: { admin: vi.fn(async () => ({ session: { shop: "demo.myshopify.com" }, admin: { graphql } })) },
}));

const { buildReviewLink, isProductGid, productReviewQrs, ReviewQrError, MAX_QR_PRODUCTS } = await import("../reviewQr.server");
const { sheetLayout, fitText, mergeQrItems, SHEET } = await import("../qrSheet");
const route = await import("../../routes/app.collect-reviews");

const gid = (n) => `gid://shopify/Product/${n}`;
const product = (n, extra = {}) => ({
  id: gid(n), title: `Product ${n}`, handle: `product-${n}`, status: "ACTIVE",
  onlineStoreUrl: `https://shop.example.com/products/product-${n}`, ...extra,
});
const shopify = (nodes, domain = "https://shop.example.com") =>
  graphql.mockImplementation(async () => new Response(JSON.stringify({ data: { shop: { primaryDomain: { url: domain } }, nodes } })));
const post = (fields) => {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    for (const value of [].concat(v)) body.append(k, value);
  }
  return route.action({ request: new Request("https://app.example.com/app/collect-reviews", { method: "POST", body }) });
};

beforeEach(() => {
  graphql.mockReset();
  access.value = true;
});

describe("review link", () => {
  it("uses the store's domain, the product handle and opens the form", () => {
    expect(buildReviewLink("https://shop.example.com", "classic-tee")).toBe("https://shop.example.com/products/classic-tee?tr_write=1");
    expect(buildReviewLink("http://shop.example.com/", "tee")).toBe("https://shop.example.com/products/tee?tr_write=1");
    expect(buildReviewLink("https://shop.example.com", "café-mug")).toBe("https://shop.example.com/products/caf%C3%A9-mug?tr_write=1");
  });
  it("refuses bad domains and handles", () => {
    expect(() => buildReviewLink("javascript:alert(1)", "tee")).toThrow(ReviewQrError);
    expect(() => buildReviewLink("", "tee")).toThrow(ReviewQrError);
    expect(() => buildReviewLink("https://shop.example.com", "")).toThrow(ReviewQrError);
    expect(() => buildReviewLink("https://shop.example.com", "../admin?x")).toThrow(ReviewQrError);
  });
  it("only accepts Shopify product ids", () => {
    expect(isProductGid(gid(123))).toBe(true);
    expect(isProductGid("gid://shopify/Customer/123")).toBe(false);
    expect(isProductGid("https://evil.example")).toBe(false);
  });
});

describe("productReviewQrs", () => {
  it("makes a scannable code for each product in one Shopify request, in order", async () => {
    shopify([product(2), product(1)]);
    const items = await productReviewQrs({ graphql }, [gid(1), gid(2), gid(1)]);
    expect(graphql).toHaveBeenCalledTimes(1);
    expect(graphql.mock.calls[0][1]).toEqual({ variables: { ids: [gid(1), gid(2)] } }); // duplicates removed
    expect(items.map((i) => [i.productId, i.title, i.url])).toEqual([
      [gid(1), "Product 1", "https://shop.example.com/products/product-1?tr_write=1"],
      [gid(2), "Product 2", "https://shop.example.com/products/product-2?tr_write=1"],
    ]);
    // The code holds exactly the product link.
    expect(items[0].svg).toBe(await QRCode.toString(items[0].url, { type: "svg", margin: 2, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } }));
  });

  it("reports per product: not found, not active, not on the online store", async () => {
    shopify([product(1, { status: "DRAFT" }), product(2, { onlineStoreUrl: null }), null]);
    const [draft, offline, missing] = await productReviewQrs({ graphql }, [gid(1), gid(2), gid(3)]);
    expect(draft.warning).toContain("isn't active");
    expect(offline.warning).toContain("Online Store");
    expect(missing).toEqual({ productId: gid(3), error: "This product wasn't found in your store." });
  });

  it("refuses empty, foreign or too many ids, and explains Shopify errors", async () => {
    await expect(productReviewQrs({ graphql }, [])).rejects.toThrow("Choose a product");
    await expect(productReviewQrs({ graphql }, [gid(1), "https://evil.example"])).rejects.toThrow("Choose a product");
    const many = Array.from({ length: MAX_QR_PRODUCTS + 1 }, (_, i) => gid(i + 1));
    await expect(productReviewQrs({ graphql }, many)).rejects.toThrow(`up to ${MAX_QR_PRODUCTS}`);
    expect(graphql).not.toHaveBeenCalled();
    graphql.mockImplementation(async () => new Response("<html>502 Bad Gateway</html>")); // not JSON
    await expect(productReviewQrs({ graphql }, [gid(1)])).rejects.toThrow("didn't respond");
  });
});

describe("collect-reviews action", () => {
  it("returns codes for several picked products", async () => {
    shopify([product(1), product(2)]);
    const res = await post({ intent: "qr", productId: [gid(1), gid(2)] });
    expect(res.ok).toBe(true);
    expect(res.items.map((i) => i.title)).toEqual(["Product 1", "Product 2"]);
  });
  it("rejects anything that isn't a product id, without calling Shopify", async () => {
    expect(await post({ intent: "qr", productId: "https://evil.example/products/x" })).toEqual({ ok: false, error: "Choose a product first." });
    expect(await post({ intent: "qr" })).toEqual({ ok: false, error: "Choose a product first." });
    expect(await post({ intent: "other" })).toEqual({ ok: false, error: "Unknown action." });
    expect(graphql).not.toHaveBeenCalled();
  });
  it("tells the page its shop and limit, and the email and coupon settings", async () => {
    const data = await route.loader({ request: new Request("https://app.example.com/app/collect-reviews") });
    expect(data).toMatchObject({ isPro: true, shop: "demo.myshopify.com", maxProducts: MAX_QR_PRODUCTS });
    // Collect reviews hub (December 2026): email requests and coupon, with safe defaults.
    expect(data.setting).toEqual(expect.objectContaining({ enabled: expect.any(Boolean), delayDays: expect.any(Number), askForMedia: expect.any(Boolean) }));
    expect(data.coupon).toEqual(expect.objectContaining({ enabled: expect.any(Boolean), code: expect.any(String) }));
    expect(typeof data.orderAccess).toBe("boolean");
    expect(Array.isArray(data.tools)).toBe(true);
  });
  it("is Advanced-only: Free stores get the paywall and can't make codes", async () => {
    access.value = false;
    expect(await route.loader({ request: new Request("https://app.example.com/app/collect-reviews") })).toEqual({ isPro: false });
    shopify([product(1)]);
    expect(await post({ intent: "qr", productId: gid(1) })).toEqual({ ok: false, error: "QR codes are part of the Advanced plan." });
    expect(graphql).not.toHaveBeenCalled();
  });
});

describe("printable sheet and list", () => {
  it("puts 12 codes on each A4 page in a 3 x 4 grid", () => {
    const pages = sheetLayout(25);
    expect(pages.map((p) => p.length)).toEqual([12, 12, 1]);
    expect(pages[0][0]).toMatchObject({ index: 0, x: SHEET.margin, y: SHEET.margin });
    expect(pages[0][2].x).toBeGreaterThan(pages[0][1].x);
    expect(pages[0][3].y).toBeGreaterThan(pages[0][0].y); // 4th code starts row 2
    for (const cell of pages.flat()) {
      expect(cell.x + cell.w).toBeLessThanOrEqual(SHEET.width - SHEET.margin + 1);
      expect(cell.y + cell.h).toBeLessThanOrEqual(SHEET.height - SHEET.margin + 1);
    }
    expect(sheetLayout(0)).toEqual([]);
  });

  it("shortens long product names to fit under a code", () => {
    const measure = (t) => t.length * 10;
    expect(fitText("Short", 100, measure)).toBe("Short");
    const fitted = fitText("A very long product name that will not fit", 120, measure);
    expect(fitted.endsWith("…")).toBe(true);
    expect(measure(fitted)).toBeLessThanOrEqual(120);
  });

  it("adds new codes after the existing ones and replaces a product picked again", () => {
    const a = { productId: gid(1), title: "A" };
    const b = { productId: gid(2), title: "B" };
    const a2 = { productId: gid(1), title: "A (new)" };
    expect(mergeQrItems([a, b], [{ productId: gid(3), title: "C" }]).map((i) => i.title)).toEqual(["A", "B", "C"]);
    expect(mergeQrItems([a, b], [a2]).map((i) => i.title)).toEqual(["A (new)", "B"]);
  });
});
