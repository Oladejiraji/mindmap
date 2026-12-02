import { tool } from "ai";
import { z } from "zod";

/*
 * Tools the chat model can call. None of them run on their own: the model
 * calls the tool, the reply ends, and the call is stored as a suggestion
 * for the user to answer (see streamAssistantResponse).
 */

export const PROPOSE_TOOL = "propose_changes";
export const REQUEST_EDIT_ACCESS_TOOL = "request_edit_access";

/** The most new nodes one suggestion can add. */
export const MAX_NEW_NODES = 6;

const blockNumber = z.number().int().min(1).describe("A block number from that document's <block> elements.");

const editSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("replace"),
    block: blockNumber,
    markdown: z.string().describe("The new content for the block. May be several blocks."),
  }),
  z.object({
    type: z.literal("insert"),
    after: z.number().int().min(0).describe("Insert after this block number. 0 inserts at the top."),
    markdown: z.string().describe("The content to insert. May be several blocks."),
  }),
  z.object({ type: z.literal("delete"), block: blockNumber }),
]);

export const chatTools = {
  [PROPOSE_TOOL]: tool({
    description:
      "Suggest changes to the canvas: edits to documents in <upstream>, new nodes, and connections. The user sees the suggestion under your reply and accepts all, some or none of it. Call at most once per reply, after your text.",
    inputSchema: z.object({
      reason: z
        .string()
        .describe("One short sentence on what changes and why, shown to the user. Example: 'Records the switch to usage-based pricing'."),
      edits: z
        .array(
          z.object({
            document: z.string().describe('The id of a document, or an editable="true" linked doc, in <upstream>, like n2.'),
            changes: z.array(editSchema).describe("Edits to its numbered blocks."),
          }),
        )
        .optional()
        .describe("Edits to documents (and editable linked docs) this chat reads. Leave out to change none."),
      newNodes: z
        .array(
          z.object({
            ref: z.string().describe("A name for it in this suggestion, like new1, to connect it."),
            type: z.enum(["document", "chat"]).describe("A document holds writing; a chat is a new conversation."),
            title: z.string().describe("A short title, 2 to 6 words."),
            content: z
              .string()
              .optional()
              .describe("A new document's starting markdown: short, a starting point the user grows. Leave out for a chat."),
          }),
        )
        .max(MAX_NEW_NODES)
        .optional()
        .describe("New nodes to add to the canvas. Leave out to add none."),
      connections: z
        .array(
          z.object({
            from: z.string().describe("What's read: this, an <upstream> id like n2, or a new node's ref."),
            to: z.string().describe("What reads it (only a chat can): this, an <upstream> chat's id, or a new chat's ref."),
          }),
        )
        .optional()
        .describe("New connections. `this` is the chat you're replying in."),
    }),
  }),
  [REQUEST_EDIT_ACCESS_TOOL]: tool({
    description:
      'Shows the user a card to let Mindmap edit linked docs marked editable="false". Only when the user asks you to change one (edit, rewrite, add to or remove from it): never when they ask to read, summarise or ask about it. Use it instead of suggesting edits to it, after a short reply saying you can read it but not edit it yet.',
    inputSchema: z.object({
      documents: z.array(z.string()).min(1).describe('Ids of linked docs in <upstream> marked editable="false", like n2.'),
    }),
  }),
};
