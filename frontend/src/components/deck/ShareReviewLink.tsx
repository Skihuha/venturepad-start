// ── Share a Deck Doctor review as a link ─────────────────────────────────────
// The founder copies a link (or emails it with "Send to a co-founder"). People with
// the link see a short preview and sign up to download the full review as a PDF.
// The founder sees how many opened and downloaded each link, and can switch it off.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Copy, Download, Eye, Link2, Loader2 } from "@/components/icons";
import { useToast } from "@/hooks/use-toast";
import { linkLive, ShareError, shareLinks, type ShareLink } from "@/lib/report-links";
import { trackEvent } from "@/lib/funnel";
import { appUrl } from "@/lib/auth-redirect";
import { nairobiDayOf } from "@/lib/tz";

const PAGE = 20;

export function ShareReviewLink({ reviewId, title }: { reviewId: string; title: string }) {
  const { toast } = useToast();
  const [links, setLinks] = useState<ShareLink[]>([]);
  const [busy, setBusy] = useState<"link" | "pdf" | string | null>(null);
  const [shown, setShown] = useState(3);
  const load = () => shareLinks.list(reviewId).then(setLinks).catch(() => undefined);
  useEffect(() => { load(); }, [reviewId]); // eslint-disable-line react-hooks/exhaustive-deps

  const fail = (e: unknown) => toast({ title: e instanceof ShareError ? e.message : "Something went wrong. Try again in a moment.", variant: "destructive" });
  const copy = async () => {
    setBusy("link");
    try {
      const l = await shareLinks.create(reviewId);
      const url = appUrl(`/r/${l.token}`);
      trackEvent("review_link_made", {});
      try { await navigator.clipboard.writeText(url); toast({ title: "Link copied", description: "Anyone with it sees a preview and signs up to download the PDF. It works for 30 days." }); }
      catch { window.prompt("Copy this link", url); }
      await load();
    } catch (e) { fail(e); } finally { setBusy(null); }
  };
  const pdf = async () => {
    setBusy("pdf");
    try { await shareLinks.ownPdf(reviewId, title); } catch (e) { fail(e); } finally { setBusy(null); }
  };
  const off = async (id: string) => {
    setBusy(id);
    try { await shareLinks.revoke(id); await load(); toast({ title: "Link switched off" }); } catch (e) { fail(e); } finally { setBusy(null); }
  };

  const live = links.filter((l) => linkLive(l));
  return (
    <Card className="p-4 space-y-3" data-gee="deck-share-link" data-testid="deck-share-link">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[200px]">
          <p className="font-semibold text-sm">Share or download this review</p>
          <p className="text-xs text-muted-foreground">The PDF has every slide's notes. A share link shows a short preview; the person signs up to VenturePrep (free) to download the PDF.</p>
        </div>
        <Button size="sm" className="h-10" disabled={!!busy} onClick={pdf} data-testid="deck-download-pdf">
          {busy === "pdf" ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Download className="h-4 w-4 mr-1" />}Download PDF
        </Button>
        <Button size="sm" variant="outline" className="h-10" disabled={!!busy} onClick={copy} data-testid="deck-copy-link">
          {busy === "link" ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Link2 className="h-4 w-4 mr-1" />}Copy share link
        </Button>
      </div>
      {live.length > 0 && (
        <ul className="space-y-1 text-xs">
          {live.slice(0, shown).map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-2 rounded border px-2 py-1">
              <span className="flex-1 min-w-[160px] text-muted-foreground">
                {l.sent_to ? `Emailed to ${l.sent_to}` : "Copied link"} · until {nairobiDayOf(l.expires_at)}
              </span>
              <span title="Opened"><Eye className="inline h-3 w-3 -mt-0.5 mr-0.5" />{l.views}</span>
              <span title="Downloaded"><Download className="inline h-3 w-3 -mt-0.5 mr-0.5" />{l.downloads}</span>
              <Button size="sm" variant="ghost" className="h-10 text-xs" disabled={busy === l.id} onClick={() => off(l.id)}>Switch off</Button>
              <Button size="sm" variant="ghost" className="h-10 text-xs" aria-label="Copy this link again"
                onClick={() => navigator.clipboard.writeText(appUrl(`/r/${l.token}`)).then(() => toast({ title: "Link copied" }), () => undefined)}><Copy className="h-3 w-3" /></Button>
            </li>
          ))}
          {live.length > shown && <li><Button size="sm" variant="ghost" className="h-10 text-xs" onClick={() => setShown(shown + PAGE)}>Show more links</Button></li>}
        </ul>
      )}
    </Card>
  );
}
