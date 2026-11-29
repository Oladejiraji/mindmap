"use client";

import type { Id } from "@convex/dataModel";
import { ChatInput, type ChatInputProps } from "./chat-input";

/**
 * The composer for a node's chat.
 * TODO(canvas-graph step 3): send into the node, and turn into Stop while
 * its reply is written. Until replies read context again, it's off.
 */
export function NodeComposer({
  nodeId,
  ...inputProps
}: { nodeId: Id<"nodes"> } & Omit<ChatInputProps, "onSend" | "busy" | "onStop">) {
  return (
    <ChatInput
      // One draft per node: switching nodes doesn't carry the text over.
      key={nodeId}
      onSend={async () => {}}
      disabled
      placeholder="Replies are coming back soon…"
      {...inputProps}
    />
  );
}
