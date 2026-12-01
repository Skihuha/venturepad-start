import * as React from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

// ── ResponsiveModal ──────────────────────────────────────────────────────────
// Phone (< 768px): bottom sheet (vaul Drawer) up to 92% of the dynamic viewport.
// Larger screens: centred dialog up to 85vh.
// In both, ONLY the body scrolls: the header and footer (e.g. "Save") stay
// pinned, and the footer respects the iPhone home-indicator safe area.
interface ResponsiveModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Pinned under the title (e.g. tabs). */
  toolbar?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  /** false = mandatory: no swipe/escape/click-outside close and no X. */
  dismissible?: boolean;
  desktopClassName?: string;
}

export function ResponsiveModal({
  open, onOpenChange, title, description, toolbar, footer, children, dismissible = true, desktopClassName,
}: ResponsiveModalProps) {
  const isMobile = useIsMobile();
  const guardedChange = (o: boolean) => {
    if (!o && !dismissible) return;
    onOpenChange(o);
  };

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={guardedChange} dismissible={dismissible} shouldScaleBackground={false}>
        <DrawerContent className="max-h-[92dvh] flex flex-col">
          <DrawerHeader className="text-left pb-2 shrink-0">
            <DrawerTitle className="flex items-center gap-2">{title}</DrawerTitle>
            {description && <DrawerDescription>{description}</DrawerDescription>}
          </DrawerHeader>
          {toolbar && <div className="px-4 pb-2 shrink-0">{toolbar}</div>}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pb-4" data-vaul-no-drag>
            {children}
          </div>
          {footer && (
            <div className="shrink-0 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {footer}
            </div>
          )}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onOpenChange={guardedChange}>
      <DialogContent
        hideClose={!dismissible}
        onEscapeKeyDown={dismissible ? undefined : (e) => e.preventDefault()}
        onPointerDownOutside={dismissible ? undefined : (e) => e.preventDefault()}
        onInteractOutside={dismissible ? undefined : (e) => e.preventDefault()}
        className={cn("max-w-2xl max-h-[85vh] flex flex-col gap-0 p-0", desktopClassName)}
      >
        <DialogHeader className="p-6 pb-3 shrink-0">
          <DialogTitle className="flex items-center gap-2">{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {toolbar && <div className="px-6 pb-3 shrink-0">{toolbar}</div>}
        <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-4">{children}</div>
        {footer && <div className="shrink-0 border-t px-6 py-4">{footer}</div>}
      </DialogContent>
    </Dialog>
  );
}
