/* eslint-env node */
// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from "vitest";
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { useEditHistory } from "../editHistory";

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

// A tiny editor with two settings, wired like app.widgets_.$key.jsx.
function mount() {
  const api = {};
  function Editor() {
    const [color, setColor] = useState("red");
    const [size, setSize] = useState(10);
    const setters = { color: setColor, size: setSize };
    const history = useEditHistory({ color, size }, (snap) => {
      for (const [k, v] of Object.entries(snap)) setters[k]?.(v);
    });
    Object.assign(api, { color, size, setColor, setSize, history });
    return null;
  }
  const root = createRoot(document.createElement("div"));
  act(() => root.render(React.createElement(Editor)));
  return api;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

describe("useEditHistory", () => {
  it("undoes and redoes real state changes", async () => {
    const ed = mount();
    expect(ed.history.canUndo).toBe(false);

    act(() => ed.setColor("blue"));
    await wait(650);
    act(() => ed.setSize(14));
    expect(ed).toMatchObject({ color: "blue", size: 14 });
    expect(ed.history.canUndo).toBe(true);

    act(() => ed.history.undo());
    expect(ed).toMatchObject({ color: "blue", size: 10 });
    act(() => ed.history.undo());
    expect(ed).toMatchObject({ color: "red", size: 10 });
    expect(ed.history.canUndo).toBe(false);
    expect(ed.history.canRedo).toBe(true);

    act(() => ed.history.redo());
    expect(ed).toMatchObject({ color: "blue", size: 10 });
    act(() => ed.history.redo());
    expect(ed).toMatchObject({ color: "blue", size: 14 });
    expect(ed.history.canRedo).toBe(false);
  });

  it("does not record its own undo as a new step", async () => {
    const ed = mount();
    act(() => ed.setColor("blue"));
    act(() => ed.history.undo());
    expect(ed.color).toBe("red");
    expect(ed.history.canUndo).toBe(false); // the restore didn't create a step
    // a real edit after undo is recorded normally
    await wait(650);
    act(() => ed.setSize(20));
    expect(ed.history.canUndo).toBe(true);
    expect(ed.history.canRedo).toBe(false);
  });

  it("reset applies defaults and can be undone", () => {
    const ed = mount();
    act(() => ed.setColor("blue"));
    act(() => ed.setSize(30));
    act(() => ed.history.reset({ color: "black", size: 12 }));
    expect(ed).toMatchObject({ color: "black", size: 12 });
    act(() => ed.history.undo());
    expect(ed).toMatchObject({ color: "blue", size: 30 });
  });

  it("reset to values already shown does nothing", () => {
    const ed = mount();
    act(() => ed.history.reset({ color: "red", size: 10 }));
    expect(ed.history.canUndo).toBe(false);
  });
});
