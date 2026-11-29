import { describe, expect, test } from "vitest";
import { UndoStack } from "./undo-stack";

/** A step that adds or takes away `n` from a counter. */
function counter() {
  const state = { value: 0 };
  const step = (n: number) => {
    state.value += n;
    return { label: `+${n}`, undo: async () => void (state.value -= n), redo: async () => void (state.value += n) };
  };
  return { state, step };
}

describe("UndoStack", () => {
  test("undoes the last step, and redoes it", async () => {
    const stack = new UndoStack();
    const { state, step } = counter();
    stack.push(step(1));
    stack.push(step(10));
    await stack.undo();
    expect(state.value).toBe(1);
    await stack.redo();
    expect(state.value).toBe(11);
  });

  test("a new step clears what could be redone", async () => {
    const stack = new UndoStack();
    const { step } = counter();
    stack.push(step(1));
    await stack.undo();
    stack.push(step(2));
    expect(stack.canRedo).toBe(false);
  });

  test("steps pressed quickly run in order", async () => {
    const stack = new UndoStack();
    const { state, step } = counter();
    stack.push(step(1));
    stack.push(step(2));
    await Promise.all([stack.undo(), stack.undo()]);
    expect(state.value).toBe(0);
    expect(stack.canUndo).toBe(false);
  });

  test("a step that fails is dropped, and the next one still runs", async () => {
    const stack = new UndoStack();
    const { state, step } = counter();
    stack.push(step(1));
    stack.push({ label: "broken", undo: () => Promise.reject(new Error("gone")), redo: async () => {} });
    await expect(stack.undo()).rejects.toThrow("gone");
    expect(stack.canRedo).toBe(false);
    await stack.undo();
    expect(state.value).toBe(0);
  });

  test("keeps the last hundred steps", async () => {
    const stack = new UndoStack();
    const { state, step } = counter();
    for (let i = 0; i < 105; i++) stack.push(step(1));
    for (let i = 0; i < 105; i++) await stack.undo();
    expect(state.value).toBe(5);
  });
});
