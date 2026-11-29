import { describe, expect, test } from "vitest";
import { BOX_LABEL, BOX_PADDING, groupBox } from "./group-box";

describe("groupBox", () => {
  test("wraps every member, with padding and room for the label", () => {
    const box = groupBox([
      { x: 0, y: 100, width: 300, height: 200 },
      { x: 400, y: 50, width: 300, height: 100 },
    ]);
    expect(box).toEqual({
      x: -BOX_PADDING,
      y: 50 - BOX_PADDING - BOX_LABEL,
      width: 700 + BOX_PADDING * 2,
      height: 250 + BOX_PADDING * 2 + BOX_LABEL,
    });
  });

  test("a group with no members has no frame", () => {
    expect(groupBox([])).toBeNull();
  });
});
