// @vitest-environment jsdom
// block-position snippet: a block added from the app goes right under the title,
// also in grouped layouts (Horizon "Details" group).
import { test, expect } from "vitest";
import fs from "fs";
const src = fs.readFileSync("extensions/product-review/snippets/block-position.liquid","utf8");
let js = src.match(/<script>([\s\S]*)<\/script>/)[1]
  .replace("{{ widget | json }}",'"star_rating_badge"').replace("{{ spot | json }}",'"under_title"')
  .replace("{{ position | default: 'auto' | json }}",'"under_title"').replace("{{ block_id | json }}",'"b1"')
  .replace("{{ request.design_mode | json }}","true").replace("{{ shop.permanent_domain | json }}",'"s"');
function run(html){
  document.body.innerHTML = html;
  Element.prototype.getClientRects = function(){ return [1]; };
  const wrap = document.getElementById("shopify-block-star");
  // emulate currentScript
  Object.defineProperty(document, "currentScript", { value: wrap.querySelector("i"), configurable: true });
  new Function(js)();
}
test("horizon: under title inside group", () => {
  run(`<div class="shopify-section"><div class="grid"><div class="media">m</div>
    <div class="details"><div class="header"><div class="text-block"><h1>Gift Card</h1></div><div class="price">$12</div></div>
    <form action="/cart/add"></form></div>
    <div class="shopify-app-block" id="shopify-block-star"><i></i>stars</div></div></div>`);
  expect(document.querySelector(".text-block").nextElementSibling.id).toBe("shopify-block-star");
});
test("dawn: flat list unchanged", () => {
  run(`<div class="shopify-section"><div class="info"><div class="t"><h1 class="product__title">X</h1></div><div class="price">$1</div>
    <form action="/cart/add"></form><div class="shopify-app-block" id="shopify-block-star"><i></i>stars</div></div></div>`);
  expect(document.querySelector(".t").nextElementSibling.id).toBe("shopify-block-star");
});
