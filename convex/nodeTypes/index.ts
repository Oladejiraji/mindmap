import { v, type Infer } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { chatData, chatType } from "./chat";
import { documentData, documentType } from "./document";
import { groupData, groupType } from "./group";
import type { NodeTypeDef } from "./types";

/*
 * Every node type, by name. Code that handles nodes (create, connect,
 * delete) goes through this registry and never switches on types itself,
 * so adding a type means adding its module here and nothing else.
 */

export const nodeDataValidator = v.union(chatData, documentData, groupData);
export type NodeData = Infer<typeof nodeDataValidator>;
export type NodeType = NodeData["type"];

const NODE_TYPES: Record<NodeType, NodeTypeDef> = {
  chat: chatType,
  document: documentType,
  group: groupType,
};

export function nodeType(node: Doc<"nodes">): NodeTypeDef {
  return NODE_TYPES[node.data.type];
}
