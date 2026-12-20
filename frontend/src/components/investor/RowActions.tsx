// ── Save / pipeline / not a fit / share, under a company row on investor Home ──
// Marks are private to the investor (lib/company-marks.ts). "Not a fit" hides the company
// from the Home lists; it can be undone from Your list.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bookmark, BookmarkCheck, ListChecks, Share2, ThumbsDown } from "@/components/icons";
import { marksApi, markIndex, shareText, type Mark } from "@/lib/company-marks";

export function useMarks() {
  const { data } = useQuery({ queryKey: ["company-marks"], queryFn: marksApi.list, staleTime: 60_000 });
  return { list: data, index: markIndex(data) };
}

export function RowActions({ slug, company, path }: { slug: string; company: string; path: string }) {
  const qc = useQueryClient();
  const { index } = useMarks();
  const mark = index.get(slug);
  const set = useMutation({
    mutationFn: (m: Mark | "none") => marksApi.set(slug, m),
    onSuccess: (m) => {
      qc.invalidateQueries({ queryKey: ["company-marks"] });
      toast.success(m === "saved" ? `${company} saved` : m === "pipeline" ? `${company} is in your pipeline` : m === "not_fit" ? `${company} hidden from your lists` : "Mark removed");
    },
    onError: () => toast.error("That didn't work. Try again."),
  });
  const toggle = (m: Mark) => set.mutate(mark === m ? "none" : m);
  const share = async () => {
    const s = shareText(company, path, window.location.origin);
    try {
      if (navigator.share) await navigator.share(s);
      else { await navigator.clipboard.writeText(s.url); toast.success("Link copied"); }
    } catch { /* the person closed the share sheet */ }
  };
  const btn = (on: boolean) =>
    `min-h-10 inline-flex items-center gap-1 rounded-full border px-3 text-xs font-medium ${on ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`;
  return (
    <div className="flex flex-wrap gap-1.5 px-4 pb-3" role="group" aria-label={`Actions for ${company}`}>
      <button type="button" disabled={set.isPending} aria-pressed={mark === "saved"} className={btn(mark === "saved")} onClick={() => toggle("saved")}>
        {mark === "saved" ? <BookmarkCheck className="h-3.5 w-3.5" aria-hidden /> : <Bookmark className="h-3.5 w-3.5" aria-hidden />} Save
      </button>
      <button type="button" disabled={set.isPending} aria-pressed={mark === "pipeline"} className={btn(mark === "pipeline")} onClick={() => toggle("pipeline")}>
        <ListChecks className="h-3.5 w-3.5" aria-hidden /> Pipeline
      </button>
      <button type="button" disabled={set.isPending} className={btn(false)} onClick={() => toggle("not_fit")}>
        <ThumbsDown className="h-3.5 w-3.5" aria-hidden /> Not a fit
      </button>
      <button type="button" className={btn(false)} onClick={share}>
        <Share2 className="h-3.5 w-3.5" aria-hidden /> Share
      </button>
    </div>
  );
}
