// Page builder design helpers (extensions/product-review/assets/tr-design.js):
// screen-size settings, hover styles and CSS kept inside the widget.
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const src = fs.readFileSync(path.resolve(__dirname, "../../../extensions/product-review/assets/tr-design.js"), "utf8");
const holder = {};
new Function("window", src)(holder); // eslint-disable-line no-new-func
const D = holder.TrDesign;

describe("screen sizes", () => {
  const st = { fontSize: 32, color: "#111", responsive: { tablet: { fontSize: 24 }, mobile: { color: "#f00" } } };

  it("tablet follows desktop and mobile follows tablet until changed", () => {
    expect(D.effective(st, "desktop").fontSize).toBe(32);
    expect(D.effective(st, "tablet")).toMatchObject({ fontSize: 24, color: "#111" });
    expect(D.effective(st, "mobile")).toMatchObject({ fontSize: 24, color: "#f00" });
  });

  it("leaves settings without changes alone", () => {
    const plain = { fontSize: 20 };
    expect(D.effective(plain, "mobile")).toBe(plain);
  });

  it("maps nested blocks and picks the size from the width", () => {
    const blocks = [{ id: "c", type: "two_col", settings: {}, columns: [[{ id: "h", type: "heading", settings: st }], []] }];
    expect(D.mapBlocks(blocks, "mobile")[0].columns[0][0].settings.color).toBe("#f00");
    expect(D.hasResponsive(blocks)).toBe(true);
    expect(D.hasResponsive([{ id: "x", settings: { responsive: { tablet: {} } } }])).toBe(false);
    expect([D.deviceFor(400), D.deviceFor(800), D.deviceFor(1200)]).toEqual(["mobile", "tablet", "desktop"]);
  });
});

describe("CSS inside the widget", () => {
  it("puts the widget in front of every selector", () => {
    const out = D.scopeCss("/* note */ .tr-card:hover, .tr-btn { color: red } body { margin: 0 } & .x { top: 0 }", "#w");
    expect(out).toBe("#w .tr-card:hover,#w .tr-btn{ color: red }#w{ margin: 0 }#w .x{ top: 0 }");
  });

  it("scopes rules inside @media and keeps @keyframes", () => {
    const out = D.scopeCss("@media (max-width: 749px) { .tr-card { padding: 8px } } @keyframes pop { from { opacity: 0 } to { opacity: 1 } }", "#w");
    expect(out).toContain("@media (max-width: 749px){#w .tr-card{ padding: 8px }}");
    expect(out).toContain("@keyframes pop{ from { opacity: 0 } to { opacity: 1 } }");
  });

  it("drops @import", () => {
    expect(D.scopeCss("@import url(x.css); .a { b: c }", "#w")).toBe("#w .a{ b: c }");
  });

  it("block CSS: plain properties style the block, rules stay inside it", () => {
    expect(D.blockRules("color: red;", "#w [b]")).toBe("#w [b]{color: red;}");
    expect(D.blockRules("& .tr-card { padding: 4px }", "#w [b]")).toBe("#w [b] .tr-card{ padding: 4px }");
    expect(D.blockRules("gap: 2px; .tr-chip { color: blue }", "#w [b]")).toBe("#w [b]{gap: 2px;}#w [b] .tr-chip{ color: blue }");
  });
});

describe("on hover", () => {
  it("styles each card of a review list", () => {
    const css = D.hoverRules("review_list", { bgColor: "#fff8e1", lift: 4, shadow: "medium" }, "#w [b]");
    expect(css).toContain("#w [b] .tr-card{transition:");
    expect(css).toContain("#w [b] .tr-card:hover{background:#fff8e1!important;box-shadow:0 4px 16px rgba(0,0,0,.12)!important;transform:translateY(-4px)}");
  });

  it("styles the block itself for other blocks, and nothing when empty", () => {
    expect(D.hoverRules("heading", { color: "#f00" }, "#w [b]")).toContain("#w [b]:hover{color:#f00!important}");
    expect(D.hoverRules("heading", { color: "" }, "#w [b]")).toBe("");
  });

  it("cannot break out of the rule", () => {
    expect(D.hoverRules("heading", { color: "red}body{display:none" }, "#w [b]")).not.toContain("}body{");
  });
});

describe("whole design", () => {
  it("collects hover, block CSS and design CSS", () => {
    const blocks = [{ id: "a1", type: "button", settings: { hover: { scale: 105 } } }, { id: "c", type: "section", settings: {}, columns: [[{ id: "p2", type: "paragraph", settings: { customCss: "color: blue;" } }]] }];
    const css = D.buildCss(blocks, ".tr-heading { font-size: 40px }", "#w");
    expect(css).toContain('#w [data-tr-block="a1"] .tr-btn:hover{transform:scale(1.05)}');
    expect(css).toContain('#w [data-tr-block="p2"]{color: blue;}');
    expect(css).toContain("#w .tr-heading{ font-size: 40px }");
  });

  it("runs the design JavaScript with the widget as root and reports errors", () => {
    const el = { marked: false };
    D.runJs("root.marked = true;", el);
    expect(el.marked).toBe(true);
    let seen = null;
    D.runJs("throw new Error('boom')", el, (e) => { seen = e.message; });
    expect(seen).toBe("boom");
  });
});
