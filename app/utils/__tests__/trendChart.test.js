// @vitest-environment jsdom
/* eslint-env node */
/* global globalThis */
import { describe, it, expect, afterEach } from "vitest";
import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import TrendChart, { niceStep, shortDate, pointLabel } from "../../components/TrendChart";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
let host;
const mount = (props) => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(React.createElement(TrendChart, props)));
  return host;
};
afterEach(() => {
  if (!root) return;
  act(() => root.unmount());
  host.remove();
  root = null;
});

const series = [
  { date: "2026-12-22", count: 2, avgRating: 4.5, replyRate: 50, mediaRate: 0, prevCount: 1, prevAvgRating: 3, prevReplyRate: null, prevMediaRate: 0 },
  { date: "2026-12-23", count: 0, avgRating: null, replyRate: null, mediaRate: null, prevCount: 0, prevAvgRating: null, prevReplyRate: null, prevMediaRate: null },
  { date: "2026-12-24", count: 5, avgRating: 3, replyRate: 20, mediaRate: 40, prevCount: 2, prevAvgRating: 5, prevReplyRate: 100, prevMediaRate: 50 },
];

describe("TrendChart helpers", () => {
  it("formats dates the same everywhere and picks round axis steps", () => {
    expect(shortDate("2026-12-04")).toBe("Dec 4");
    expect(pointLabel({ date: "2026-12-18", endDate: "2026-12-24" })).toBe("Dec 18 – Dec 24");
    expect([0.5, 1, 1.25, 3, 7, 12, 30, 260].map(niceStep)).toEqual([1, 1, 2, 5, 10, 20, 50, 500]);
  });
});

describe("TrendChart", () => {
  it("draws whole-number count ticks and a readable summary", () => {
    const el = mount({ series, metric: "count" });
    const ticks = [...el.querySelectorAll("svg text")].map((t) => t.textContent);
    expect(ticks.slice(0, 5)).toEqual(["0", "2", "4", "6", "8"]);
    expect(el.querySelector("svg").getAttribute("aria-label")).toBe("Reviews collected from Dec 22 to Dec 24. Highest 5, lowest 0.");
  });

  it("breaks the line where a rate has no data instead of drawing zero", () => {
    const el = mount({ series, metric: "avgRating" });
    // two separate points (one each side of the gap) -> two dots, no connecting line for this period
    expect(el.querySelectorAll('circle[fill="#257de0"]')).toHaveLength(2);
  });

  it("shows both values for a point from the keyboard and hides on Escape", () => {
    const el = mount({ series, metric: "replyRate" });
    const hit = el.querySelector("rect[tabindex]");
    act(() => hit.focus());
    expect(el.querySelector('[role="status"]').textContent).toContain("Dec 24");
    expect(el.querySelector('[role="status"]').textContent).toContain("20%");
    expect(el.querySelector('[role="status"]').textContent).toContain("100%");
    act(() => hit.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })));
    expect(el.querySelector('[role="status"]').textContent).toContain("Dec 23");
    expect(el.querySelector('[role="status"]').textContent).toContain("No data");
    act(() => hit.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(el.querySelector('[role="status"]')).toBeNull();
  });

  it("opens a table with every point, newest first", () => {
    const el = mount({ series, metric: "mediaRate" });
    const btn = [...el.querySelectorAll("s-button")].find((b) => b.textContent === "Show as table");
    act(() => btn.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    const rows = [...el.querySelectorAll("s-table-row")].map((r) => [...r.querySelectorAll("s-table-cell")].map((c) => c.textContent));
    expect(rows).toEqual([["Dec 24", "40%", "50%"], ["Dec 23", "No data", "No data"], ["Dec 22", "0%", "0%"]]);
  });
});
