// ── "Are you sure?" ─────────────────────────────────────────────────────────
// One dialog for every delete, instead of the browser's confirm() box (which some in-app
// browsers block, so the delete silently did nothing).
//   if (!(await askConfirm({ title: "Delete this link?", body: "…", action: "Delete link" }))) return;
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type ConfirmRequest = { title: string; body?: string; /** What the button does: "Delete link", not "OK". */ action: string };
type Pending = ConfirmRequest & { resolve: (yes: boolean) => void };

let show: ((p: Pending) => void) | null = null;

export function askConfirm(req: ConfirmRequest): Promise<boolean> {
  return new Promise((resolve) => (show ? show({ ...req, resolve }) : resolve(false)));
}

/** Mounted once, in App. */
export function ConfirmHost() {
  const [pending, setPending] = useState<Pending | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    show = (p) => { setPending((old) => { old?.resolve(false); return p; }); setOpen(true); };
    return () => { show = null; };
  }, []);
  const answer = (yes: boolean) => { pending?.resolve(yes); setOpen(false); };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) answer(false); }}>
      <DialogContent role="alertdialog" hideClose className="max-w-md" data-testid="confirm-dialog"
        {...(pending?.body ? {} : { "aria-describedby": undefined })}>
        <DialogHeader>
          <DialogTitle className="leading-snug">{pending?.title}</DialogTitle>
          {pending?.body && <DialogDescription>{pending.body}</DialogDescription>}
        </DialogHeader>
        <DialogFooter className="gap-2 sm:space-x-0">
          <Button variant="outline" onClick={() => answer(false)}>Cancel</Button>
          <Button variant="destructive" onClick={() => answer(true)} data-testid="confirm-yes">{pending?.action}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
