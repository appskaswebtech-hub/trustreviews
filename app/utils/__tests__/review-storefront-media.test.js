// @vitest-environment jsdom
/* eslint-env node */
/* eslint-env browser */
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const SCRIPT = resolve(process.cwd(), "extensions/product-review/assets/review.js");

// Runs the real storefront script (extensions/product-review/assets/review.js)
// in a page and checks the media helpers it defines globally.
beforeAll(() => {
  window.fetch = async () => ({ ok: false, json: async () => ({}) });
  const code = readFileSync(SCRIPT, "utf8");
  // Global (indirect) eval, like a <script> tag. The widget's own start-up may
  // fail without its theme markup; the helper functions are declared first.
  try {
    (0, eval)(code);
  } catch {
    /* expected: no widget markup in this test page */
  }
});

const BASE = "https://trustreviews.kaswebtechsolutions.com";

describe("review.js media", () => {
  it("never points at the staging server", () => {
    const code = readFileSync(SCRIPT, "utf8");
    expect(code).not.toMatch(/staging/i);
  });

  it("prefixes uploaded paths, keeps absolute URLs and drops unsafe ones", () => {
    const r = window.resolveMediaUrl;
    expect(typeof r).toBe("function");
    expect(r("/uploads/a.jpg", BASE)).toBe(`${BASE}/uploads/a.jpg`);
    expect(r("https://cdn.example.com/a.jpg", BASE)).toBe("https://cdn.example.com/a.jpg");
    expect(r("https://x.com/a.jpg'); alert(1); //", BASE)).toBe("");
    expect(r('/a.jpg" onerror="alert(1)', BASE)).toBe("");
    expect(r("javascript:alert(1)", BASE)).toBe("");
    expect(r("", BASE)).toBe("");
    expect(r(null, BASE)).toBe("");
  });

  it("opens the full-size image from the given URL without parsing it as HTML", () => {
    window.openMediaModal(`${BASE}/uploads/a.jpg`, "image");
    const img = document.querySelector(".media-modal img");
    expect(img.getAttribute("src")).toBe(`${BASE}/uploads/a.jpg`);

    document.querySelector(".media-modal").click(); // closes
    window.openMediaModal('x" onerror="window.__pwned=1', "image");
    expect(document.querySelector(".media-modal img").getAttribute("onerror")).toBeNull();
    expect(window.__pwned).toBeUndefined();
  });
});

describe("review.js opens the form from a QR link", () => {
  const setup = ({ hidden = false } = {}) => {
    document.body.innerHTML = `
      <button id="open-review" style="${hidden ? "display:none" : ""}">Write a Review</button>
      <div id="review-form" style="display:none"><input id="name" /></div>`;
  };

  it("does nothing on a normal product page visit", () => {
    setup();
    window.history.pushState({}, "", "/products/tee");
    expect(window.openReviewFromLink()).toBe(false);
    expect(document.getElementById("review-form").style.display).toBe("none");
  });

  it("opens the form and focuses the first field for ?tr_write=1 and #write-review", () => {
    for (const url of ["/products/tee?tr_write=1", "/products/tee#write-review"]) {
      setup();
      window.history.pushState({}, "", url);
      expect(window.openReviewFromLink()).toBe(true);
      expect(document.getElementById("review-form").style.display).toBe("block");
      expect(document.getElementById("open-review").style.display).toBe("none");
      expect(document.activeElement.id).toBe("name");
    }
  });

  it("respects a form the merchant turned off", () => {
    setup({ hidden: true });
    window.history.pushState({}, "", "/products/tee?tr_write=1");
    expect(window.openReviewFromLink()).toBe(false);
    expect(document.getElementById("review-form").style.display).toBe("none");
    document.body.innerHTML = ""; // block not rendered at all
    expect(window.openReviewFromLink()).toBe(false);
  });
});
