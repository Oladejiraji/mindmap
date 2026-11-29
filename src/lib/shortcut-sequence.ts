/*
 * Two-key shortcuts pressed one after the other, like "G then H". Each
 * key press moves the state on: it completes a sequence, starts one, or
 * clears it. Pure, so the window listener only feeds it keys.
 */

/** How long after the first key the second still counts (ms). */
export const SEQUENCE_TIMEOUT = 1000;

/** The first key of a sequence, waiting for the second. */
export type SequencePending = { key: string; at: number };

export type SequenceStep = {
  pending: SequencePending | null;
  /** The id of the sequence this key completed, if any. */
  matched: string | null;
};

export function stepSequence(
  sequences: readonly { id: string; combo: readonly string[] }[],
  pending: SequencePending | null,
  key: string,
  now: number,
): SequenceStep {
  const pressed = key.toUpperCase();
  if (pending && now - pending.at <= SEQUENCE_TIMEOUT) {
    const done = sequences.find((s) => s.combo[0] === pending.key && s.combo[1] === pressed);
    if (done) return { pending: null, matched: done.id };
  }
  const starts = sequences.some((s) => s.combo[0] === pressed);
  return { pending: starts ? { key: pressed, at: now } : null, matched: null };
}
