import { useEffect, useState } from "react";
import { useSearchParams, useNavigate, Link } from "react-router-dom";
import { apiClient } from "@/lib/api-client";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";
import { Loader2, CheckCircle, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get("token");

  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!token) { setStatus("error"); setErrorMsg("No verification token found."); return; }
    apiClient.post<{ verified: boolean }>("/auth/verify-email", { token })
      .then(() => setStatus("success"))
      .catch((e: any) => { setStatus("error"); setErrorMsg(e?.detail || e?.message || "Verification failed."); });
  }, [token]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 bg-background">
      <Link to="/" className="mb-10 hover:opacity-80 transition-opacity">
        <VenturePrepLogo size="md" />
      </Link>

      <div className="max-w-md w-full text-center space-y-6 animate-fade-in">
        {status === "loading" && (
          <>
            <div className="h-20 w-20 rounded-full bg-accent/10 flex items-center justify-center mx-auto">
              <Loader2 className="h-10 w-10 text-accent animate-spin" />
            </div>
            <h1 className="font-sans text-2xl font-bold">Verifying your email…</h1>
            <p className="text-muted-foreground">Just a moment while we confirm your address.</p>
          </>
        )}

        {status === "success" && (
          <>
            <div className="h-20 w-20 rounded-full bg-emerald-500/10 flex items-center justify-center mx-auto">
              <CheckCircle className="h-10 w-10 text-emerald-500" />
            </div>
            <h1 className="font-sans text-2xl font-bold">Email verified ✓</h1>
            <p className="text-muted-foreground">
              You're all set. Welcome to VenturePrep — let's get you investor-ready.
            </p>
            <Button
              size="lg"
              className="w-full border-0 font-bold"
              style={{ background: "hsl(var(--accent))", color: "#000" }}
              onClick={() => navigate("/dashboard")}
            >
              Open My Dashboard →
            </Button>
          </>
        )}

        {status === "error" && (
          <>
            <div className="h-20 w-20 rounded-full bg-destructive/10 flex items-center justify-center mx-auto">
              <XCircle className="h-10 w-10 text-destructive" />
            </div>
            <h1 className="font-sans text-2xl font-bold">Verification failed</h1>
            <p className="text-muted-foreground">{errorMsg}</p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Button variant="outline" onClick={() => navigate("/login")}>Back to Login</Button>
              <Button onClick={() => navigate("/dashboard")}>Go to Dashboard</Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
