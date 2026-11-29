import { cn } from "@/lib/utils";

/** A key, as in a keyboard shortcut. */
export function Kbd({ size = "sm", children }: { size?: "sm" | "md"; children: React.ReactNode }) {
  return (
    <kbd
      className={cn(
        "inline-flex items-center justify-center bg-surface-container font-sans text-caption-lg font-medium text-fg-secondary inset-ring-[0.5px] inset-ring-border-strong",
        size === "sm" ? "h-5 min-w-5 rounded-sm px-1" : "h-6 min-w-6 rounded-md px-1.5",
      )}
    >
      {children}
    </kbd>
  );
}
