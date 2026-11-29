"use client";

import { useSyncExternalStore } from "react";

/*
 * Reviewing a waiting suggestion: whether it's previewed on the canvas
 * (its new nodes as ghosts, its edits in the documents), and which of its
 * changes you've left out, to accept the rest. Shared by the chat's card,
 * the ghosts and the document previews, so it lives outside React.
 *
 * Kept per suggestion, so a new suggestion starts previewed with nothing
 * left out. Changes are by index into the suggestion's ops.
 */

export type ReviewState = {
  /** Suggestions whose preview was turned off. */
  hidden: ReadonlySet<string>;
  /** Suggestion → the changes left out of it. */
  skipped: ReadonlyMap<string, ReadonlySet<number>>;
};

let state: ReviewState = { hidden: new Set(), skipped: new Map() };
const serverState: ReviewState = { hidden: new Set(), skipped: new Map() };
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function set(next: ReviewState) {
  state = next;
  listeners.forEach((listener) => listener());
}

export function useSuggestionReview() {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => serverState,
  );
}

/** Whether a waiting suggestion is previewed. On until turned off. */
export function isPreviewed(review: ReviewState, suggestionId: string) {
  return !review.hidden.has(suggestionId);
}

export function togglePreview(suggestionId: string) {
  const hidden = new Set(state.hidden);
  if (!hidden.delete(suggestionId)) hidden.add(suggestionId);
  set({ ...state, hidden });
}

const NONE: ReadonlySet<number> = new Set();

/** The changes left out of a suggestion. */
export function skippedChanges(review: ReviewState, suggestionId: string): ReadonlySet<number> {
  return review.skipped.get(suggestionId) ?? NONE;
}

/** Leaves a change out of a suggestion, or puts it back. */
export function toggleSkipped(suggestionId: string, change: number) {
  const changes = new Set(skippedChanges(state, suggestionId));
  if (!changes.delete(change)) changes.add(change);
  const skipped = new Map(state.skipped);
  skipped.set(suggestionId, changes);
  set({ ...state, skipped });
}

/** "Accept", or "Accept 2 of 3" when some changes are left out. */
export function acceptLabel(skipped: number, total: number) {
  return skipped > 0 ? `Accept ${total - skipped} of ${total}` : "Accept";
}
