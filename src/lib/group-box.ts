/*
 * Where a boxed group's frame goes: around its members as they are now,
 * with room above for its label. Computed every render from the members'
 * positions, so the frame follows them while they're dragged.
 */

type Box = { x: number; y: number; width: number; height: number };

/** Space between the frame and its members. */
export const BOX_PADDING = 24;
/** Room above the members for the group's label. */
export const BOX_LABEL = 36;

/** The frame around `members`, or null for a group with none. */
export function groupBox(members: readonly Box[]): Box | null {
  if (members.length === 0) return null;
  const left = Math.min(...members.map((m) => m.x));
  const top = Math.min(...members.map((m) => m.y));
  const right = Math.max(...members.map((m) => m.x + m.width));
  const bottom = Math.max(...members.map((m) => m.y + m.height));
  return {
    x: left - BOX_PADDING,
    y: top - BOX_PADDING - BOX_LABEL,
    width: right - left + BOX_PADDING * 2,
    height: bottom - top + BOX_PADDING * 2 + BOX_LABEL,
  };
}
