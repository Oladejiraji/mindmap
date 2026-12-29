"use client";

import { useEffect, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ThinkingOrb } from "thinking-orbs";
import { cn } from "@/lib/utils";
import { useAnimatedReplies } from "@/lib/preferences";
import { STREAM_FADE_MS, rehypeStreamWords } from "@/lib/rehype-stream-words";
import type { Doc } from "@convex/dataModel";
import { CodeBlock } from "./code-block";

/** Code blocks get a Copy button. */
const COMPONENTS = { pre: CodeBlock };

export function MessageBubble({
  message,
  thinking = true,
}: {
  message: Doc<"messages">;
  /** Shows "Thinking…" while a reply has no words yet. Off when something else says it. */
  thinking?: boolean;
}) {
  const isUser = message.role === "user";
  const isStreaming = message.isStreaming === true;
  const isEmpty = message.content.length === 0;

  // Word fade while streaming: when each word first appeared (kept across
  // renders so shown words never re-fade), and a short tail after the
  // stream ends so the last words finish their fade instead of snapping.
  const [arrivals] = useState(() => new Map<number, number>());
  const [settling, setSettling] = useState(false);
  const [wasStreaming, setWasStreaming] = useState(isStreaming);
  if (wasStreaming !== isStreaming) {
    setWasStreaming(isStreaming);
    if (!isStreaming) setSettling(true);
  }
  useEffect(() => {
    if (!settling) return;
    const t = setTimeout(() => setSettling(false), STREAM_FADE_MS);
    return () => clearTimeout(t);
  }, [settling]);
  const [animatedReplies] = useAnimatedReplies();
  const fading = animatedReplies && (isStreaming || settling);

  return (
    <div className={cn("flex", isUser ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "text-body-base text-fg-primary",
          // ChatGPT-style: your turns in a soft grey bubble, replies as plain text.
          // Radius is half a one-line bubble (20px line + 2×10px padding), so
          // one-liners are pills and longer messages keep soft corners.
          isUser ? "max-w-[75%] rounded-[20px] bg-component px-4 py-2.5 [corner-shape:round]" : "w-full"
        )}
      >
        {isEmpty && isStreaming && !thinking ? null : isEmpty && isStreaming ? (
          // Waiting for the first words: a "Thinking…" line, not the model's
          // reasoning (that needs the backend to stream it)
          <div className="flex items-center gap-2 text-body-sm" role="status">
            {/* Dotted thought orb (thinking-orbs); a still frame under reduced motion */}
            <ThinkingOrb state="working" size={20} theme="light" aria-hidden />
            <span className="gradient-text-shimmer">Thinking…</span>
          </div>
        ) : (
          <div className="markdown-body">
            {/* Default escapes raw HTML — never add rehype-raw without rehype-sanitize.
                While streaming, each new word fades in as it arrives. */}
            <Markdown remarkPlugins={[remarkGfm]} components={COMPONENTS} rehypePlugins={fading ? [[rehypeStreamWords, { arrivals }]] : undefined}>
              {message.content}
            </Markdown>
          </div>
        )}
      </div>
    </div>
  );
}
