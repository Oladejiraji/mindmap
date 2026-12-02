"use client";

import type { Doc } from "@convex/dataModel";
import { RenderIf } from "@/components/shared/render-if";
import { MessageBubble } from "../message-bubble";
import { SuggestionCard, SuggestionPlaceholder, type Suggestion } from "../suggestion-card";
import { MessageActions } from "./message-actions";
import { MessageAttachments } from "./message-attachments";
import { MessagePages } from "./message-pages";
import { EditAccessCard, WaitingDocs } from "@/components/connections/connect-card";
import { ReplyInterrupted } from "./reply-interrupted";
import { ReplySteps } from "./reply-steps";

/** One message, with what came with it: attached files, context steps, pages read, a suggestion, Try again, actions. */
export function MessageItem({
  message,
  suggestion,
  priorMessages,
  reads,
  onRetry,
  onBranch,
  onSend,
}: {
  message: Doc<"messages">;
  /** The changes this reply suggested, if any. */
  suggestion?: Suggestion;
  /** How many messages came before it in its node. */
  priorMessages: number;
  /** Shows the context steps above a reply. */
  reads?: string[];
  /** Offers Try again if this reply failed. */
  onRetry?: () => void;
  /** Adds Branch from here to the actions under a finished reply. */
  onBranch?: () => void;
  /** Sends a message in its chat, from a card in the reply (the last one only). */
  onSend?: (content: string) => Promise<void>;
}) {
  const isReply = message.role !== "user";
  return (
    // data-message: the chat around it finds the newest one to scroll to.
    // data-role: so it can indent replies to line up with its composer.
    <div data-message data-role={message.role} className="group/msg">
      <RenderIf condition={isReply && !!reads}>
        <ReplySteps
          message={message}
          reads={reads ?? []}
          priorMessages={priorMessages}
          suggested={!!suggestion || !!message.draftingSuggestion}
        />
      </RenderIf>
      {/* Files sent with a message sit above it, like what it's about. */}
      <RenderIf condition={!isReply && !!message.attachments?.length}>
        <MessageAttachments message={message} />
      </RenderIf>
      {/* With the steps line above, it says "Thinking…", so the bubble doesn't too. */}
      <MessageBubble message={message} thinking={!(isReply && reads)} />
      <RenderIf condition={!isReply && !!message.attachments?.length}>
        <WaitingDocs nodeIds={message.attachments ?? []} afterSend />
      </RenderIf>
      <RenderIf condition={isReply && !message.isStreaming}>
        <MessagePages message={message} />
        <EditAccessCard message={message} onUse={onSend} />
      </RenderIf>
      {suggestion && <SuggestionCard suggestion={suggestion} />}
      <RenderIf condition={!suggestion && !!message.isStreaming && !!message.draftingSuggestion}>
        <SuggestionPlaceholder draft={message.draftSuggestion} />
      </RenderIf>
      <RenderIf condition={message.interrupted !== undefined}>
        <ReplyInterrupted failed={message.interrupted === "failed"} onRetry={onRetry} />
      </RenderIf>
      <RenderIf condition={!message.isStreaming && !!message.content.trim()}>
        <MessageActions content={message.content} onBranch={isReply ? onBranch : undefined} mine={!isReply} />
      </RenderIf>
    </div>
  );
}
