/*
 * Undo and redo for the canvas: each step knows how to undo itself and do
 * itself again. In memory, per canvas, the most recent steps only, so it's
 * gone on reload (like Slashspace). Typing has its own undo, in the editor.
 */

export type UndoStep = {
  /** What it did, for the toast if undoing fails. */
  label: string;
  undo: () => Promise<unknown>;
  redo: () => Promise<unknown>;
};

const LIMIT = 100;

export class UndoStack {
  private past: UndoStep[] = [];
  private future: UndoStep[] = [];
  // Steps run one at a time, in order, even when the keys are pressed quickly.
  private running: Promise<unknown> = Promise.resolve();

  /** Records something just done. Anything undone before it can't be redone any more. */
  push(step: UndoStep) {
    this.past.push(step);
    if (this.past.length > LIMIT) this.past.shift();
    this.future = [];
  }

  /** Undoes the last step. A step that fails is dropped, and the error passed on. */
  undo(): Promise<void> {
    return this.run(this.past, this.future, (step) => step.undo());
  }

  redo(): Promise<void> {
    return this.run(this.future, this.past, (step) => step.redo());
  }

  get canUndo() {
    return this.past.length > 0;
  }

  get canRedo() {
    return this.future.length > 0;
  }

  private run(from: UndoStep[], to: UndoStep[], apply: (step: UndoStep) => Promise<unknown>): Promise<void> {
    const next = this.running.then(async () => {
      const step = from.pop();
      if (!step) return;
      await apply(step);
      to.push(step);
    });
    // A failure ends this step only; the next one still runs.
    this.running = next.catch(() => {});
    return next;
  }
}
