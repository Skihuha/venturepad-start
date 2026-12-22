// ── OverlayPanel ─────────────────────────────────────────────────────────────
// For panels that draw their own card on a dark backdrop. It adds what a plain
// <div className="fixed inset-0"> doesn't: a name for screen readers, focus that
// goes in, stays in and returns to the button, and Escape to close. A press on the
// backdrop doesn't close it, so a half-filled form isn't lost by a slip of the thumb.
import type { ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { cn } from "@/lib/utils";

interface Props {
  title: string;
  onClose: () => void;
  /** Classes of the backdrop. */
  className?: string;
  children: ReactNode;
}

export function OverlayPanel({ title, onClose, className, children }: Props) {
  const focus = useReturnFocus({});
  return (
    <DialogPrimitive.Root open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className={cn("fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-black/60 backdrop-blur-sm", className)}>
          <div className="flex min-h-full items-center justify-center p-4">
            <DialogPrimitive.Content aria-describedby={undefined} className="flex w-full justify-center outline-none"
              onPointerDownOutside={(e) => e.preventDefault()} onInteractOutside={(e) => e.preventDefault()} {...focus}>
              <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
              {children}
            </DialogPrimitive.Content>
          </div>
        </DialogPrimitive.Overlay>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
