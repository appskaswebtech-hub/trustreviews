/* eslint-env node */
import { describe, it, expect } from "vitest";
import { historyReducer, createHistory, HISTORY_LIMIT, MERGE_WINDOW_MS } from "../editHistory";

const change = (state, values, now, extra = {}) => historyReducer(state, { type: "change", values, now, ...extra });

describe("edit history", () => {
  it("records separate changes as separate undo steps", () => {
    let s = createHistory({ color: "red" });
    s = change(s, { color: "blue" }, 1000);
    s = change(s, { color: "green" }, 1000 + MERGE_WINDOW_MS + 1);
    expect(s.past).toEqual([{ color: "red" }, { color: "blue" }]);
    s = historyReducer(s, { type: "undo" });
    expect(s.present).toEqual({ color: "blue" });
    s = historyReducer(s, { type: "undo" });
    expect(s.present).toEqual({ color: "red" });
    expect(historyReducer(s, { type: "undo" })).toBe(s); // nothing left
  });

  it("merges a burst of edits (typing, dragging a slider) into one step", () => {
    let s = createHistory({ size: 10 });
    s = change(s, { size: 11 }, 1000);
    s = change(s, { size: 12 }, 1100);
    s = change(s, { size: 13 }, 1200);
    expect(s.past).toEqual([{ size: 10 }]);
    s = historyReducer(s, { type: "undo" });
    expect(s.present).toEqual({ size: 10 });
  });

  it("redo replays undone steps, and a new edit clears redo", () => {
    let s = createHistory({ a: 1 });
    s = change(s, { a: 2 }, 0);
    s = change(s, { a: 3 }, 5000);
    s = historyReducer(s, { type: "undo" });
    s = historyReducer(s, { type: "undo" });
    s = historyReducer(s, { type: "redo" });
    expect(s.present).toEqual({ a: 2 });
    expect(s.future).toEqual([{ a: 3 }]);
    s = change(s, { a: 9 }, 20000);
    expect(s.future).toEqual([]);
    expect(historyReducer(s, { type: "redo" })).toBe(s);
  });

  it("ignores changes that don't change anything", () => {
    const s = createHistory({ a: 1, b: [1, 2] });
    expect(change(s, { a: 1, b: [1, 2] }, 0)).toBe(s);
  });

  it("makes reset its own step even right after an edit", () => {
    let s = createHistory({ a: 1 });
    s = change(s, { a: 2 }, 1000);
    s = change(s, { a: 0 }, 1050, { forceStep: true }); // reset
    expect(s.past).toEqual([{ a: 1 }, { a: 2 }]);
    s = historyReducer(s, { type: "undo" });
    expect(s.present).toEqual({ a: 2 });
    // the next edit after a reset is not merged into it
    s = createHistory({ a: 1 });
    s = change(s, { a: 0 }, 1000, { forceStep: true });
    s = change(s, { a: 5 }, 1010);
    expect(s.past).toEqual([{ a: 1 }, { a: 0 }]);
  });

  it("sync moves present without adding a step", () => {
    let s = createHistory({ a: 1 });
    s = historyReducer(s, { type: "sync", values: { a: 7 } });
    expect(s).toMatchObject({ past: [], present: { a: 7 }, future: [] });
  });

  it(`keeps at most ${HISTORY_LIMIT} steps`, () => {
    let s = createHistory({ n: 0 });
    for (let i = 1; i <= HISTORY_LIMIT + 10; i += 1) s = change(s, { n: i }, i * 10_000);
    expect(s.past).toHaveLength(HISTORY_LIMIT);
    expect(s.past[0]).toEqual({ n: 10 });
  });
});
