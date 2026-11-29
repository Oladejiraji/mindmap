"use client";

import { memo, useState } from "react";
import { Position, type NodeProps } from "@xyflow/react";
import { CustomHandle } from "@/components/auth-canvas/custom-handle";
import { Menu } from "@base-ui/react/menu";
import { Ellipsis } from "lucide-react";
import { NODE_META } from "@/components/nodes/meta";
import { cn } from "@/lib/utils";
import { useCanvasActions } from "./canvas-actions";
import { NodeTitle } from "./nodes/node-title";
import type { GroupNode } from "./use-flow-nodes";

const item =
  "corner-squircle flex cursor-pointer items-center gap-2 rounded-[14px] px-2 py-1.5 outline-none data-highlighted:bg-background-4";

/**
 * A group on the canvas. Boxed: a frame around its members, behind them,
 * dragged by its empty space or label. Loose: a small card of its own.
 * Either way it's one source when connected (right handle), and moving it
 * moves its members.
 */
export const GroupCard = memo(function GroupCard({ data: { node, members }, selected }: NodeProps<GroupNode>) {
  const actions = useCanvasActions();
  const look = node.data.type === "group" ? node.data.look : "loose";
  const boxed = look === "box";
  const Icon = NODE_META.group.icon;

  return (
    <div
      className={cn(
        "group relative size-full cursor-grab active:cursor-grabbing",
        boxed
          ? "rounded-4xl bg-foreground/3 inset-ring-[0.5px] inset-ring-border-default"
          : "flex items-center rounded-3xl bg-white p-2 shadow-node",
        selected && "ring-2 ring-ring",
      )}
    >
      <div className={cn("flex h-5 w-full items-center gap-1", boxed && "absolute top-3 right-3 left-3 w-auto")}>
        <span className="flex size-5 shrink-0 items-center justify-center text-fg-secondary">
          <Icon className="size-3.5" />
        </span>
        <NodeTitle
          id={node._id}
          title={node.title}
          onRename={(_, title) => actions.rename(node._id, title)}
          className="text-fg-primary focus-visible:ring-1 focus-visible:ring-ring"
        />
        <span className="shrink-0 text-caption-lg text-fg-tertiary">{members}</span>
        <span className="ml-auto flex shrink-0 items-center">
          <GroupMenu
            boxed={boxed}
            onLook={() => actions.setLook(node._id, boxed ? "loose" : "box")}
            onUngroup={() => actions.ungroup(node._id)}
            onDelete={() => actions.remove([node._id])}
          />
        </span>
      </div>
      <CustomHandle type="source" position={Position.Right} />
    </div>
  );
});

function GroupMenu({
  boxed,
  onLook,
  onUngroup,
  onDelete,
}: {
  boxed: boolean;
  onLook: () => void;
  onUngroup: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Menu.Root open={open} onOpenChange={setOpen}>
      <Menu.Trigger
        onMouseDown={(e) => e.stopPropagation()}
        aria-label="Group options"
        className={cn(
          "nodrag flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md transition-opacity",
          open ? "opacity-100" : "opacity-0 group-hover:opacity-100",
        )}
      >
        <Ellipsis className="size-3" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={6} align="end" className="z-50">
          <Menu.Popup className="corner-squircle w-52 rounded-4xl bg-white p-1.5 text-body-sm text-fg-primary shadow-large outline-none">
            <Menu.Item className={item} onClick={onLook}>
              {boxed ? "Show as a card" : "Show as a box"}
            </Menu.Item>
            <Menu.Item className={item} onClick={onUngroup}>
              Ungroup
            </Menu.Item>
            <Menu.Item className={cn(item, "text-destructive")} onClick={onDelete}>
              Delete group and nodes
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
