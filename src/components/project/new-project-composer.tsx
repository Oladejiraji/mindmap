"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation } from "convex/react";
import type { Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { handleError } from "@/lib/handle-error";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { routes } from "@/lib/routes";
import { ChatInput } from "@/components/chat/chat-input";
import { useComposerAttachments } from "@/components/chat/use-composer-attachments";
import { RefusedFilesDialog } from "@/components/shared/refused-files-dialog";
import { FILE_ACCEPT } from "@/lib/prepare-files";
import { LogoIcon } from "@/components/icons/sidebar-toggle";
import { RenderIf } from "@/components/shared/render-if";
import { startersFor } from "./starter-prompts";
import { useInitialOrg } from "./initial-org";

/*
 * The /new page: what you type starts a project, named after it, and is
 * sent into the chat it starts with. Files attached here wait until then,
 * and become nodes connected into that chat before the message goes. It
 * opens on the canvas with the chat selected, so the reply streams into
 * its card.
 */

/**
 * A stand-in name from what was typed, until the chat's own title names
 * the project: its first line, without links, cut at a word. Empty if
 * that leaves nothing (a message that starts with a link).
 */
const MAX_NAME = 60;
function nameFrom(text: string): string {
  const line = (text.trim().split("\n")[0] ?? "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<?https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (line.length <= MAX_NAME) return line;
  const cut = line.slice(0, MAX_NAME);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 20 ? cut.lastIndexOf(" ") : MAX_NAME)}…`;
}

export function NewProjectComposer() {
  const router = useRouter();
  const createProject = useMutation(api.projects.create);
  const sendMessage = useMutation(api.chat.send);
  // If the project was made but the message didn't send, the next try
  // sends into that project rather than making another.
  const created = useRef<{ projectId: Id<"projects">; chatId: Id<"nodes"> } | null>(null);
  // The + menu can hand over text typed into its search (?name=).
  const initial = useSearchParams().get("name") ?? "";
  // Sent: the box waits, busy, until the canvas opens.
  const [leaving, setLeaving] = useState(false);
  // No chat yet: attached files wait in the box until the project exists.
  const files = useComposerAttachments(null);

  // Starters follow the onboarding use cases. The layout's copy shows
  // until the live query arrives (null is a real answer: no org).
  const initialOrg = useInitialOrg();
  const { data: liveOrg } = useAuthedConvexQuery(api.organizations.current, {});
  const orgData = liveOrg === undefined ? initialOrg : liveOrg;
  const useCases = orgData?.org?.useCases;
  const starters = useMemo(() => startersFor(useCases ?? []), [useCases]);

  const firstName = orgData?.user.name?.trim().split(/\s+/)[0];

  // Rejecting keeps the text in the box for another try.
  const start = async (content: string) => {
    try {
      const name = nameFrom(content);
      created.current ??= await createProject({ ...(name && { name }), autoNamed: true });
      const { projectId, chatId } = created.current;
      const attachments = await files.commit({ projectId, chatId });
      await sendMessage({ nodeId: chatId, content, ...(attachments.length > 0 && { attachments }) });
      files.clear();
      setLeaving(true);
      router.replace(routes.reveal(projectId, chatId));
    } catch (err) {
      handleError(err, "Failed to start chat");
      throw err;
    }
  };

  return (
    <div className="flex h-full flex-col items-center justify-center overflow-y-auto px-6 pb-[6vh]">
      <div className="flex w-full max-w-180 flex-col gap-6">
        <div className="flex flex-col items-center gap-4">
          {/* The app mark, as in the sidebar */}
          <span
            aria-hidden
            className="flex size-10 items-center justify-center rounded-xl bg-brand-solid text-on-brand-solid"
          >
            <LogoIcon className="h-auto w-5" />
          </span>
          <h1 className="text-center text-heading-6 font-medium text-balance text-fg-primary">
            What are you trying to figure out
            <RenderIf condition={!!firstName}>, {firstName}</RenderIf>?
          </h1>
        </div>
        <ChatInput
          key={initial}
          defaultValue={initial}
          onSend={start}
          busy={leaving}
          starters={starters}
          size="large"
          placeholder="Describe a question, a problem or an idea…"
          attachments={files.tiles}
          attachmentsBusy={files.busy}
          onAttach={(list) => void files.attach(list)}
          onDraftChange={files.draftChanged}
          onRemoveAttachment={files.remove}
          accept={FILE_ACCEPT}
        />
        <RefusedFilesDialog refused={files.refused} onClose={files.clearRefused} />
      </div>
    </div>
  );
}
