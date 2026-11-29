import { v } from "convex/values";
import type { NodeTypeDef } from "./types";

/**
 * How a group shows: a small card of its own with members anywhere
 * ("loose"), a box hugging its members ("box"), or its members folded
 * into one card ("stack").
 */
export const groupLookValidator = v.union(v.literal("loose"), v.literal("box"), v.literal("stack"));

/** Holds members (nodes whose `groupId` is it), moves them as one, and is one source when connected. */
export const groupData = v.object({ type: v.literal("group"), look: groupLookValidator });

export const groupType: NodeTypeDef = {
  receives: false,
  // Membership lives on the members, so a group has no rows of its own.
  create: async () => {},
  // Read through its members (lib/context), not as itself.
  toContext: async () => null,
  purge: async () => {},
};
