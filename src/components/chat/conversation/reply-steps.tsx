import { CheckIcon } from "@/components/icons/check-icon";

/* What the model reads before replying, the same context the backend
 * builds (convex/lib/context.ts): the nodes connected into this one, then
 * this node's earlier messages. One row per step: check, step, muted detail. */
export function ReplySteps({ reads, priorMessages }: { reads: string[]; priorMessages: number }) {
  const steps: { label: string; detail: string }[] = [];
  if (reads.length > 0) {
    const names = reads.slice(0, 2).join(" · ");
    const more = reads.length - 2;
    steps.push({ label: "Read connected nodes", detail: more > 0 ? `${names} +${more}` : names });
  }
  if (priorMessages > 0) {
    steps.push({
      label: "Read the conversation",
      detail: `${priorMessages} ${priorMessages === 1 ? "message" : "messages"}`,
    });
  }
  if (steps.length === 0) return null;
  return (
    <ul className="mb-3 flex flex-col gap-1.5" aria-label="Context">
      {steps.map((s) => (
        <li key={s.label} className="flex min-w-0 items-center gap-2.5 text-body-sm">
          <CheckIcon className="size-4 shrink-0 text-fg-tertiary" aria-hidden />
          <span className="shrink-0 text-fg-secondary">{s.label}</span>
          <span className="truncate text-fg-tertiary">{s.detail}</span>
        </li>
      ))}
    </ul>
  );
}
