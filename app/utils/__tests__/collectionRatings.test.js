// @vitest-environment jsdom
import { test, expect, vi } from "vitest";
import fs from "node:fs";

const card = (id, handle, name) => `
<product-card class="product-card" data-product-id="${id}">
  <a id="abc123def" href="/products/${handle}" class="product-card__link" aria-label="${name}"></a>
  <div class="product-card__content layout-panel-flex layout-panel-flex--column">
    <div class="card-gallery"><a href="/products/${handle}"><img src="x.jpg"></a><div class="product-badges"><span>Sold out</span></div></div>
    <a class="contents user-select-text" href="/products/${handle}">
      <div class="spacing-style text-block paragraph rte"><p role="heading" aria-level="3">${name}</p></div>
    </a>
    <div class="price">$28.00</div>
  </div>
</product-card>`;

// Horizon product-list: name is <p role="heading"> inside <a class="contents">.
test("Horizon product-list cards get stars", async () => {
  document.body.innerHTML = `<main><div class="product-grid">${card(111111111, "shirt", "Sea Glass Shirt")}${card(222222222, "pajama", "Wild Horses Pajama")}</div></main>
  <script type="application/json" id="trust-cr-config">{"starColor":"#F59E0B","emptyColor":"#D1D5DB","starSize":15,"starGap":1,"textFormat":"count","textColor":"#000","textSize":13,"showEmpty":false,"justify":"flex-start","marginTop":4,"marginBottom":4,"currentProductId":null}</script>`;
  window.HTMLElement.prototype.getClientRects = function () { return [{}]; };
  global.fetch = vi.fn(async (u) => {
    u = String(u);
    if (u.includes("ratings-batch")) return { ok: true, json: async () => ({ ratings: { "111111111": { average: 4.5, count: 3 }, "222222222": { average: 5, count: 1 } } }) };
    const h = u.split("/products/")[1].replace(".js", "");
    return { ok: true, json: async () => ({ id: h === "shirt" ? 111111111 : 222222222 }) };
  });
  window.eval(fs.readFileSync("extensions/product-review/assets/collection-ratings.js", "utf8"));
  await new Promise((r) => setTimeout(r, 50));
  const slots = document.querySelectorAll(".trust-cr");
  expect(slots.length).toBe(2);
  expect(slots[0].textContent).toContain("(3)");
});
