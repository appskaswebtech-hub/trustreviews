// @vitest-environment jsdom
/* eslint-env node */
/* global globalThis */
import { describe, it, expect, afterEach } from "vitest";
import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import TopicHeatmap from "../../components/TopicHeatmap";
import { aggregateTopics } from "../reviewTopics";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
let host;
const mount = (props) => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  const router = createMemoryRouter([{ path: "/", element: React.createElement(TopicHeatmap, props) }]);
  act(() => root.render(React.createElement(RouterProvider, { router })));
  return host;
};
afterEach(() => {
  if (!root) return;
  act(() => root.unmount());
  host.remove();
  root = null;
});

const data = aggregateTopics(
  [
    { id: 7, rating: 1, comment: "The seams split after one wash", productId: 10, shopifyProductId: "111" },
    { id: 8, rating: 5, comment: "Fits perfectly", productId: 10, shopifyProductId: "111" },
  ],
  new Map([[0, [{ topic: "quality", sign: "neg" }]], [1, [{ topic: "fit", sign: "pos" }]]]),
);
const report = {
  ...data,
  rows: data.rows.map((r) => ({ ...r, title: r.key === "all" ? "All products" : "Classic Tee" })),
  reviewCount: 2, periodDays: 90, generatedAt: "2026-12-24T10:00:00Z",
};
const cell = (label) => [...host.querySelectorAll("button")].find((b) => b.getAttribute("aria-label")?.startsWith(label));

describe("TopicHeatmap", () => {
  it("labels every cell, and clicking one shows its real reviews with a link", () => {
    mount({ report, aiEnabled: true });
    const quality = cell("Quality, Classic Tee");
    expect(quality.getAttribute("aria-label")).toBe("Quality, Classic Tee: 1 mention: 1 complaint");
    expect(quality.textContent).toBe("1");
    expect(cell("Shipping, Classic Tee").disabled).toBe(true); // not mentioned
    act(() => quality.click());
    expect(quality.getAttribute("aria-pressed")).toBe("true");
    expect(host.textContent).toContain("The seams split after one wash");
    expect(host.querySelector('a[href="/app/reviews/7"]')).not.toBeNull();
    expect(host.textContent).not.toContain("Fits perfectly");
    act(() => quality.click());
    expect(host.textContent).not.toContain("The seams split");
  });

  it("asks to make a heatmap when there is none, and explains when AI is off", () => {
    mount({ report: null, aiEnabled: true });
    expect(host.textContent).toContain("No heatmap yet");
    expect(host.querySelector("s-button").textContent).toBe("Make heatmap");
    act(() => root.unmount());
    host.remove();
    mount({ report: null, aiEnabled: false });
    expect(host.textContent).toContain("Connect your AI");
    expect(host.querySelector("s-button")).toBeNull();
  });
});
