import { describe, expect, test } from "vitest";
import { SEQUENCE_TIMEOUT, stepSequence, type SequencePending } from "./shortcut-sequence";

const SEQUENCES = [
  { id: "home", combo: ["G", "H"] },
  { id: "guide", combo: ["G", "G"] },
];

/** Presses keys at the given times, returning what the last one matched. */
function press(...keys: [string, number][]) {
  let pending: SequencePending | null = null;
  let matched: string | null = null;
  for (const [key, at] of keys) ({ pending, matched } = stepSequence(SEQUENCES, pending, key, at));
  return { pending, matched };
}

describe("stepSequence", () => {
  test("the first key waits for the second", () => {
    expect(press(["g", 0])).toEqual({ pending: { key: "G", at: 0 }, matched: null });
  });

  test("the second key completes it, either case", () => {
    expect(press(["g", 0], ["h", 200]).matched).toBe("home");
    expect(press(["G", 0], ["H", 200]).matched).toBe("home");
  });

  test("the same key twice is its own sequence", () => {
    expect(press(["g", 0], ["g", 200]).matched).toBe("guide");
  });

  test("too long a pause doesn't count", () => {
    expect(press(["g", 0], ["h", SEQUENCE_TIMEOUT + 1]).matched).toBeNull();
  });

  test("after too long a pause, the same key starts again", () => {
    const late = SEQUENCE_TIMEOUT + 1;
    expect(press(["g", 0], ["g", late])).toEqual({ pending: { key: "G", at: late }, matched: null });
  });

  test("a key that doesn't follow clears it", () => {
    expect(press(["g", 0], ["x", 100])).toEqual({ pending: null, matched: null });
    expect(press(["g", 0], ["x", 100], ["h", 200]).matched).toBeNull();
  });

  test("a second key alone does nothing", () => {
    expect(press(["h", 0])).toEqual({ pending: null, matched: null });
  });

  test("once matched, it starts over", () => {
    expect(press(["g", 0], ["h", 100], ["h", 200])).toEqual({ pending: null, matched: null });
  });
});
