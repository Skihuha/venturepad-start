import { Zap } from "lucide-react";
import { Link } from "react-router-dom";
import { VentureChat } from "@/components/layout/VentureChat";

export function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Minimal public nav — matches AppLayout top bar style */}
      <header className="sticky top-0 z-50 bg-background/80 backdrop-blur border-b border-border">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 hover:opacity-80 transition-opacity">
            <div
              className="h-8 w-8 rounded-lg flex items-center justify-center"
              style={{ background: "linear-gradient(135deg, #6041ce, #4f35a8)" }}
            >
              <Zap className="h-4 w-4 text-white" />
            </div>
            <span className="font-sans text-lg font-bold text-foreground">VenturePrep</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors px-3 py-1.5 rounded-md hover:bg-muted"
            >
              Log in
            </Link>
          </div>
        </div>
      </header>

      {/* Page content centred in a max-width container */}
      <main className="flex-1 max-w-4xl mx-auto w-full px-4 py-10">
        {children}
      </main>
      {/* Vee in guest mode for visitors (member mode if they're already signed in) */}
      <VentureChat />
    </div>
  );
}
