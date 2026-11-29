import { Fragment } from "react";
import type { Shortcut } from "@/lib/shortcuts";
import { RenderIf } from "@/components/shared/render-if";
import { Kbd } from "./kbd";

/** A shortcut's keys: side by side when pressed together, "G then H" for a sequence. */
export function ShortcutKeys({
  shortcut,
  size,
}: {
  shortcut: Pick<Shortcut, "combo" | "sequence">;
  size?: "sm" | "md";
}) {
  return (
    <span className="flex items-center gap-1">
      {shortcut.combo.map((key, i) => (
        <Fragment key={`${key}-${i}`}>
          <RenderIf condition={!!shortcut.sequence && i > 0}>
            <span className="px-0.5 text-caption-lg text-fg-tertiary">then</span>
          </RenderIf>
          <Kbd size={size}>{key}</Kbd>
        </Fragment>
      ))}
    </span>
  );
}
