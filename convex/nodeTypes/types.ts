import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";

/**
 * What every node type supplies. A type's small, fixed facts live in the
 * node's `data`; anything big or often changing lives in its own table,
 * made by `create` and removed by `purge`.
 */
/** Content as editable blocks: block n is `blocks[n - 1]`; `before` and `after` are shown around them, not editable. */
export type EditableContent = { blocks: string[]; revision: string; before: string; after: string };

export type NodeTypeDef = {
  /** Whether connections can come into it. A type turns this on once it uses what it receives. */
  receives: boolean;
  /** Makes the type's own rows, right after the node is inserted. */
  create: (ctx: MutationCtx, node: Doc<"nodes">) => Promise<void>;
  /**
   * How a node downstream reads it: its content as text, or null if it
   * has none of its own (a group, whose members are read instead).
   */
  toContext: (ctx: QueryCtx, node: Doc<"nodes">) => Promise<string | null>;
  /**
   * A file the model reads as itself (an image, a PDF), beside its text:
   * a URL it can fetch, and what kind of file it is. Only file types have one.
   */
  toFile?: (ctx: QueryCtx, node: Doc<"nodes">) => Promise<{ url: string; mediaType: string } | null>;
  /**
   * Its content as numbered blocks the AI can edit, and the version they
   * were read at, if the type is editable that way and this one is now (a
   * linked doc read as an owner allowed to edit it). Documents are edited
   * as their markdown instead.
   */
  toEditable?: (ctx: QueryCtx, node: Doc<"nodes">) => Promise<EditableContent | null>;
  /** Removes the type's own rows and stored files, when the node is deleted for good. */
  purge: (ctx: MutationCtx, node: Doc<"nodes">) => Promise<void>;
};
