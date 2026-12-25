// app/utils/editHistory.js
// Undo / redo / reset for the widget editors. The page gives the current
// settings as one plain object (`values`) and a function that applies a
// snapshot back to its own state (`apply`). Changes made within a short window
// (typing, dragging a slider) are merged into one undo step.
import { useCallback, useEffect, useReducer, useRef } from "react";

export const HISTORY_LIMIT = 50;
export const MERGE_WINDOW_MS = 600;

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function createHistory(initial) {
  return { past: [], present: initial, future: [], lastChangeAt: 0 };
}

// Pure reducer, exported for tests.
export function historyReducer(state, action) {
  switch (action.type) {
    case "change": {
      const next = action.values;
      if (same(next, state.present)) return state;
      const now = action.now ?? Date.now();
      // Inside the merge window the step already on the stack keeps the
      // value from before the burst started; only `present` moves on.
      const merge = state.past.length > 0 && now - state.lastChangeAt < MERGE_WINDOW_MS && !action.forceStep;
      const past = merge ? state.past : [...state.past, state.present].slice(-HISTORY_LIMIT);
      return { past, present: next, future: [], lastChangeAt: action.forceStep ? 0 : now };
    }
    case "undo": {
      if (!state.past.length) return state;
      const previous = state.past[state.past.length - 1];
      return { past: state.past.slice(0, -1), present: previous, future: [state.present, ...state.future], lastChangeAt: 0 };
    }
    case "redo": {
      if (!state.future.length) return state;
      const [next, ...rest] = state.future;
      return { past: [...state.past, state.present].slice(-HISTORY_LIMIT), present: next, future: rest, lastChangeAt: 0 };
    }
    case "sync":
      // The page applied a snapshot itself (undo/redo/reset): no new step.
      return { ...state, present: action.values };
    default:
      return state;
  }
}

export function useEditHistory(values, apply) {
  const [state, dispatch] = useReducer(historyReducer, values, createHistory);
  const applyingRef = useRef(false);
  const applyRef = useRef(apply);
  applyRef.current = apply;
  const key = JSON.stringify(values);

  // Record every change the merchant makes.
  useEffect(() => {
    if (applyingRef.current) {
      applyingRef.current = false;
      dispatch({ type: "sync", values });
      return;
    }
    dispatch({ type: "change", values });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const restore = useCallback((snapshot) => {
    applyingRef.current = true;
    applyRef.current(snapshot);
  }, []);

  const undo = useCallback(() => {
    if (!state.past.length) return;
    restore(state.past[state.past.length - 1]);
    dispatch({ type: "undo" });
  }, [state.past, restore]);

  const redo = useCallback(() => {
    if (!state.future.length) return;
    restore(state.future[0]);
    dispatch({ type: "redo" });
  }, [state.future, restore]);

  // Reset is one undoable step.
  const reset = useCallback((defaults) => {
    if (same(defaults, state.present)) return;
    dispatch({ type: "change", values: defaults, forceStep: true });
    restore(defaults);
  }, [state.present, restore]);

  return { canUndo: state.past.length > 0, canRedo: state.future.length > 0, undo, redo, reset };
}
