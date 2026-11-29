import { Fragment } from "react";
import type { Shortcut } from "@/lib/shortcuts";
import { RenderIf } from "@/components/shared/render-if";
import { Kbd } from "./kbd";

/**
 * A shortcut's keys: side by side when pressed together, "G then H" for a
 * sequence or something typed ("# then Space"), and a mouse gesture by
 * name, in words rather than keys.
 */
export function ShortcutKeys({
  shortcut,
  size,
}: {
  shortcut: Pick<Shortcut, "combo" | "sequence" | "typed" | "gesture">;
  size?: "sm" | "md";
}) {
  if (shortcut.gesture) {
    return <span className="text-caption-lg whitespace-nowrap text-fg-secondary">{shortcut.combo[0]}</span>;
  }
  const inTurn = shortcut.sequence || shortcut.typed;
  return (
    <span className="flex items-center gap-1">
      {shortcut.combo.map((key, i) => (
        <Fragment key={`${key}-${i}`}>
          <RenderIf condition={!!inTurn && i > 0}>
            <span className="px-0.5 text-caption-lg text-fg-tertiary">then</span>
          </RenderIf>
          <Kbd size={size}>{key}</Kbd>
        </Fragment>
      ))}
    </span>
  );
}
