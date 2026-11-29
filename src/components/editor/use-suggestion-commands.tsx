"use client";

import { Check, Eye, EyeOff, X } from "lucide-react";
import type { Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { acceptArgs } from "@/lib/accept-suggestion";
import { useCommands } from "@/lib/commands/registry";
import {
  acceptLabel,
  isPreviewed,
  skippedBranches,
  skippedEdits,
  toggleEditPreview,
  useEditPreview,
} from "@/lib/edit-preview";
import { handleError } from "@/lib/handle-error";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { useConvexMutation } from "@/lib/use-convex-mutation";

/**
 * Accept, reject or preview the suggestion waiting on a node, from the
 * palette: the same as its card and bar, which they stay in step with.
 * Accept keeps what's been left out (it reads "Accept 2 of 3").
 */
export function useSuggestionCommands({ nodeId, enabled }: { nodeId: Id<"nodes">; enabled: boolean }) {
  const { data: proposals } = useAuthedConvexQuery(api.proposals.listByNode, enabled ? { nodeId } : "skip");
  const { data: node } = useAuthedConvexQuery(api.nodes.get, enabled ? { nodeId } : "skip");
  const { data: nodes } = useAuthedConvexQuery(
    api.nodes.listByThread,
    enabled && node ? { threadId: node.threadId } : "skip",
  );
  const accept = useConvexMutation(api.proposals.accept);
  const reject = useConvexMutation(api.proposals.reject);
  const previewState = useEditPreview();

  useCommands("suggestion", () => {
    const proposal = enabled ? proposals?.find((p) => p.state === "pending") : undefined;
    if (!proposal) return [];
    const branchCount = proposal.branches?.length ?? 0;
    const total = (proposal.changes?.length ?? 0) + branchCount;
    const skipped = skippedEdits(previewState, proposal._id).size + skippedBranches(previewState, proposal._id).size;
    const previewing = isPreviewed(previewState, proposal._id);
    return [
      ...(skipped < total
        ? [
            {
              id: "suggestion:accept",
              title: `${acceptLabel(skipped, total)} suggestion`,
              keywords: ["apply", "approve", "yes"],
              icon: <Check />,
              run: () =>
                accept
                  .mutate(acceptArgs(proposal._id, nodeId, branchCount, nodes, previewState))
                  .catch((err) => handleError(err, "Failed to apply the suggestion")),
            },
          ]
        : []),
      {
        id: "suggestion:reject",
        title: "Reject suggestion",
        keywords: ["discard", "dismiss", "no"],
        icon: <X />,
        run: () =>
          reject.mutate({ proposalId: proposal._id }).catch((err) => handleError(err, "Failed to reject the suggestion")),
      },
      {
        id: "suggestion:preview",
        title: previewing ? "Exit suggestion preview" : "Preview suggestion",
        keywords: ["show", "hide", "changes"],
        icon: previewing ? <EyeOff /> : <Eye />,
        run: () => toggleEditPreview(proposal._id),
      },
    ];
  });
}
