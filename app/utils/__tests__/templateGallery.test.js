/* eslint-env node */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createFakeDb } from "./fakeDb";

const fakeDb = createFakeDb();
const access = { value: true };
vi.mock("../../db.server", () => ({ default: fakeDb }));
vi.mock("../../shopify.server", () => ({
  authenticate: {
    admin: vi.fn(async () => ({ session: { shop: "demo.myshopify.com" } })),
    public: { appProxy: vi.fn(async () => ({ session: { shop: "demo.myshopify.com" } })) },
  },
}));
vi.mock("../planGuard.server", () => ({ hasAdvancedAccess: vi.fn(async () => access.value) }));

const { GALLERY, galleryCards } = await import("../templateGallery");
const { BLOCK_DEFS, SPACING_DEF, STYLE_DEF } = await import("../builderBlocks");
const route = await import("../../routes/app.template-gallery");
const proxy = await import("../../routes/api.review");
const { titleBarFor } = await import("../../components/AdminTitleBar");

const SHOP = "demo.myshopify.com";
beforeEach(() => {
  fakeDb._reset();
  access.value = true;
});

function walk(blocks, visit) {
  for (const blk of blocks) {
    visit(blk);
    if (blk.columns) blk.columns.forEach((col) => walk(col, visit));
  }
}

describe("gallery templates", () => {
  it("are complete builder blocks, like the Page Builder makes them", () => {
    expect(GALLERY.length).toBeGreaterThanOrEqual(8);
    expect(new Set(GALLERY.map((t) => t.id)).size).toBe(GALLERY.length);
    for (const tpl of GALLERY) {
      const blocks = tpl.build(tpl.accent);
      const ids = [];
      walk(blocks, (blk) => {
        const def = BLOCK_DEFS[blk.type];
        expect(def, `${tpl.id}: ${blk.type}`).toBeTruthy();
        ids.push(blk.id);
        for (const key of Object.keys({ ...def.defaults, ...SPACING_DEF, ...STYLE_DEF })) {
          expect(blk.settings, `${tpl.id}/${blk.type}.${key}`).toHaveProperty(key);
        }
        // select fields only use values the editor offers
        for (const prop of def.props || []) {
          if (prop.type === "select" && blk.settings[prop.key] !== undefined) {
            const allowed = prop.options.map((o) => (typeof o === "string" ? o : o.value));
            expect(allowed, `${tpl.id}/${blk.type}.${prop.key}`).toContain(blk.settings[prop.key]);
          }
        }
        if (def.isContainer) expect(blk.columns).toHaveLength(def.colCount);
      });
      expect(new Set(ids).size).toBe(ids.length);
      expect(blocks.some((blk) => blk.type === "review_list" || blk.columns?.flat().some((c) => c.type === "review_list"))
        || blocks.some((blk) => blk.type === "slider")).toBe(true); // every template shows reviews
      expect(JSON.parse(JSON.stringify(blocks))).toEqual(blocks);
    }
  });

  it("previews are layout sketches without any review text", () => {
    const cards = galleryCards();
    expect(cards[0]).toEqual({ id: "clean-classic", name: "Clean Classic", description: expect.any(String), accent: "#1f2937", outline: expect.any(Array) });
    const text = JSON.stringify(cards.map((c) => c.outline));
    expect(text).not.toMatch(/comment|customer|rating"/i);
  });
});

describe("using a template", () => {
  const post = (id) => {
    const body = new FormData();
    body.set("id", id);
    return route.action({ request: new Request("https://app.example.com/app/template-gallery", { method: "POST", body }) });
  };

  it("is Advanced-only", async () => {
    access.value = false;
    expect(await post("clean-classic")).toEqual({ ok: false, message: "Templates are part of the Advanced plan." });
    expect(fakeDb.widgetTemplate._rows()).toHaveLength(0);
    expect((await route.loader({ request: new Request("https://app.example.com/app/template-gallery") })).isPro).toBe(false);
  });

  it("copies the template into the store's designs; the first one becomes active", async () => {
    expect(await post("minimal-list")).toMatchObject({ ok: true, message: "\"Minimal List\" added and set as your active design" });
    expect(await post("minimal-list")).toMatchObject({ ok: true, message: "\"Minimal List (2)\" added to your designs" });
    expect(await post("nope")).toEqual({ ok: false, message: "This template isn't available." });
    const rows = fakeDb.widgetTemplate._rows();
    expect(rows.map((r) => [r.shop, r.name, r.isDefault])).toEqual([[SHOP, "Minimal List", true], [SHOP, "Minimal List (2)", false]]);
    expect(rows[0].blocks[0].id).not.toBe(rows[1].blocks[0].id);
  });

  it("the installed design is what the storefront's custom template widget gets", async () => {
    fakeDb.store._seed([{ id: 1, shop: SHOP, language: "en" }]);
    await post("minimal-list");
    const res = await proxy.loader({ request: new Request(`https://app.example.com/api/review?shop=${SHOP}&type=widget-defaults&widgetKey=custom_template&locale=en`) });
    const json = await res.json();
    expect(json.settings).toMatchObject({ defaultStyle: "list_view", accentColor: "#111111", showWriteReviewBtn: true });
    expect(json.blocks.map((blk) => blk.type)).toEqual(["heading", "summary", "divider", "review_list", "write_review"]);
  });

  it("has a back button to My Custom Design", () => {
    expect(titleBarFor("/app/template-gallery")).toEqual({ title: "Template gallery", parent: { to: "/app/customize", label: "My Custom Design" } });
  });
});
