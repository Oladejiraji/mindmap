"use client";

import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import type { Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { handleError } from "@/lib/handle-error";
import { FILE_ACCEPT } from "@/lib/prepare-files";
import { routes } from "@/lib/routes";
import { RefusedFilesDialog } from "@/components/shared/refused-files-dialog";
import { WaitingDocs } from "@/components/connections/connect-card";
import { ChatInput, type ChatInputProps } from "./chat-input";
import { useComposerAttachments } from "./use-composer-attachments";

/**
 * The composer for a node's thread: sends into the node, and turns into
 * Stop while its reply is written. Files attached here become nodes
 * connected into the chat (use-composer-attachments), and the message
 * records them. Everything else is ChatInput's.
 */
export function NodeComposer({
  nodeId,
  projectId,
  ...inputProps
}: { nodeId: Id<"nodes">; projectId: Id<"projects"> } & Omit<
  ChatInputProps,
  "onSend" | "busy" | "onStop" | "attachments" | "onAttach" | "onDraftChange" | "onRemoveAttachment" | "onOpenAttachment" | "attachmentsBusy"
>) {
  const router = useRouter();
  const { data: messages } = useAuthedConvexQuery(api.messages.listByNode, { nodeId });
  const sendMessage = useMutation(api.chat.send);
  const stopReply = useMutation(api.chat.stop);
  const files = useComposerAttachments({ projectId, chatId: nodeId });
  const isStreaming = messages?.some((m) => m.isStreaming) ?? false;

  // Resolves once the message is saved (the reply streams in after);
  // rejecting keeps the text and the files in the box.
  const send = async (content: string) => {
    try {
      // Waits for any doc linked just before sending.
      const attachments = await files.commit({ projectId, chatId: nodeId });
      await sendMessage({ nodeId, content, ...(attachments.length > 0 && { attachments }) });
      files.clear();
    } catch (err) {
      handleError(err, "Failed to send message");
      throw err;
    }
  };
  const stop = () => {
    stopReply({ nodeId }).catch((err) => handleError(err, "Couldn't stop the reply"));
  };

  return (
    <>
      {/* Attached docs that can't be read until you connect, with the button that does. */}
      <WaitingDocs nodeIds={files.nodeIds} dismissible />
      {/* One draft per node: switching nodes doesn't carry the text over. */}
      <ChatInput
        key={nodeId}
        onSend={send}
        busy={isStreaming}
        onStop={stop}
        attachments={files.tiles}
        attachmentsBusy={files.busy}
        onAttach={(list) => void files.attach(list)}
        onDraftChange={files.draftChanged}
        onRemoveAttachment={files.remove}
        onOpenAttachment={(key) => {
          const attached = files.nodeOf(key);
          if (attached) router.push(routes.reveal(projectId, attached));
        }}
        accept={FILE_ACCEPT}
        {...inputProps}
      />
      <RefusedFilesDialog refused={files.refused} onClose={files.clearRefused} />
    </>
  );
}
