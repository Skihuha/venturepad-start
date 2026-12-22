// ── A shared Deck Doctor review (/r/:token) ──────────────────────────────────
// What someone sees when a founder sends them their review: the score, the
// investor's view and the top three changes. The full review is a PDF, downloaded
// after signing up (or signing in). After sign-up the reader comes straight back
// here and the download starts (lib/report-links: rememberSharedReview).
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Download, FileText, Loader2, LogIn, UserPlus } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAuthStore } from "@/stores/auth-store";
import { rememberSharedReview, ShareError, shareLinks, type PreviewAnswer } from "@/lib/report-links";
import { trackEvent } from "@/lib/funnel";
import { isNetworkError, NETWORK_MESSAGE } from "@/lib/human-error";

const humanError = (e: unknown) => (isNetworkError(e) ? NETWORK_MESSAGE : "Something went wrong. Try again in a moment.");

export default function SharedReviewPage() {
  const { token = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const [data, setData] = useState<PreviewAnswer | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const auto = useRef(false);

  useEffect(() => {
    let live = true;
    shareLinks.preview(token)
      .then((d) => { if (!live) return; setData(d); trackEvent("shared_review_view", { state: d.state, signed_in: signedIn }); })
      .catch((e) => live && setErr(e instanceof ShareError ? e.message : humanError(e)));
    return () => { live = false; };
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  const download = async () => {
    if (!data?.preview) return;
    setBusy(true); setErr("");
    try {
      await shareLinks.download(token, data.preview.title);
      trackEvent("shared_review_download", { own: data.own });
      setDone(true);
    } catch (e) {
      if (e instanceof ShareError && e.code === "auth_required") { signUp(); return; }
      setErr(e instanceof ShareError ? e.message : humanError(e));
    } finally { setBusy(false); }
  };
  const signUp = (mode: "signup" | "login" = "signup") => {
    rememberSharedReview(token);
    trackEvent("shared_review_signup", { mode });
    navigate(mode === "signup" ? "/auth?signup=1" : "/login");
  };

  // Back from sign-up: download once, then tidy the address.
  useEffect(() => {
    if (auto.current || !signedIn || params.get("download") !== "1" || data?.state !== "ok") return;
    auto.current = true;
    params.delete("download"); setParams(params, { replace: true });
    void download();
  }, [signedIn, data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data && !err) return <div className="min-h-[50vh] grid place-items-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  const p = data?.preview;
  return (
    <div className="mx-auto max-w-2xl px-4 py-8 space-y-4" data-testid="shared-review">
      {data && <p className="text-sm text-muted-foreground">{data.own ? "Your shared review: this is what people with the link see." : `${data.shared_by} shared their Deck Doctor review with you.`}</p>}

      {!data && err && (
        <Card className="p-6 space-y-3 text-center">
          <h1 className="text-xl font-black">We can't open this review</h1>
          <p className="text-sm text-muted-foreground" role="alert">{err}</p>
          <p className="text-sm">Ask the founder for a new link, or see what the review does.</p>
          <Button asChild variant="outline" className="min-h-[44px]"><Link to="/tools/deck-doctor">What is Deck Doctor?</Link></Button>
        </Card>
      )}

      {data && data.state !== "ok" && (
        <Card className="p-5 space-y-2">
          <h1 className="font-black"><AlertTriangle className="inline h-4 w-4 mr-1 -mt-0.5 text-amber-600" />{data.message}</h1>
          <Button asChild variant="outline" className="min-h-[44px]"><Link to="/tools/deck-doctor">What is Deck Doctor?</Link></Button>
        </Card>
      )}

      {p && (
        <>
          <Card className="p-5 space-y-3">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Deck Doctor review</p>
            <h1 className="text-2xl font-black leading-tight">{p.title}</h1>
            {p.health !== null && (
              <div className="flex items-baseline gap-2"><span className="text-4xl font-black text-primary">{p.health}</span><span className="text-sm text-muted-foreground">/ 100 deck health</span></div>
            )}
            {p.verdict && <p className="text-sm"><b>What an investor would think: </b>{p.verdict}</p>}
          </Card>

          {p.top.length > 0 && (
            <Card className="p-5 space-y-2">
              <h2 className="font-black">The changes that matter most</h2>
              <ol className="list-decimal pl-5 space-y-1 text-sm">
                {p.top.map((t, i) => <li key={i}>{t.slide ? <b>Slide {t.slide}: </b> : null}{t.change}</li>)}
              </ol>
              {p.missing.length > 0 && <p className="text-sm text-muted-foreground">Missing slides: {p.missing.join(", ")}.</p>}
            </Card>
          )}

          <Card className="p-5 space-y-3 border-primary/40 bg-primary/5" data-gee="shared-review-download">
            <p className="font-black"><FileText className="inline h-4 w-4 mr-1 -mt-0.5" />The full review (PDF)</p>
            <p className="text-sm text-muted-foreground">
              Every slide{p.slides ? ` (${p.slides})` : ""}: what it does, the questions an investor will ask, and the words to change.
              {!signedIn && " Sign up to VenturePrep to download it. It's free, and you'll come straight back here."}
            </p>
            {signedIn ? (
              <Button className="min-h-[44px] w-full sm:w-auto" disabled={busy} onClick={download} data-testid="shared-review-download">
                {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}Download the PDF
              </Button>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button className="min-h-[44px]" onClick={() => signUp("signup")} data-testid="shared-review-signup"><UserPlus className="h-4 w-4 mr-2" />Sign up free to download</Button>
                <Button variant="outline" className="min-h-[44px]" onClick={() => signUp("login")}><LogIn className="h-4 w-4 mr-2" />I have an account</Button>
              </div>
            )}
            {done && <p className="text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="inline h-4 w-4 mr-1 -mt-0.5" />Downloaded. Check your downloads folder.</p>}
          </Card>

          {signedIn && !data?.own && (
            <Card className="p-5 space-y-2">
              <p className="font-black">Have a deck of your own?</p>
              <p className="text-sm text-muted-foreground">Deck Doctor reviews it slide by slide, the way an investor reads it.</p>
              <Button asChild variant="outline" className="min-h-[44px]"><Link to="/deck/review">Review my deck</Link></Button>
            </Card>
          )}
        </>
      )}
      {data && err && <p className="text-sm text-destructive" role="alert">{err}</p>}
    </div>
  );
}
