import { Link } from "react-router-dom";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";
import { VentureChatLazy as VentureChat } from "@/components/layout/VentureChatLazy";

export function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Minimal public nav — matches AppLayout top bar style */}
      <header className="sticky top-0 z-50 bg-background/80 backdrop-blur border-b border-border">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link to="/" aria-label="VenturePrep home" className="flex items-center min-h-[44px] hover:opacity-80 transition-opacity">
            <VenturePrepLogo size="md" />
          </Link>
          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className="inline-flex items-center min-h-[40px] text-sm font-medium text-muted-foreground hover:text-foreground transition-colors px-3 rounded-md hover:bg-muted"
            >
              Log in
            </Link>
          </div>
        </div>
      </header>

      {/* Page content centred in a max-width container */}
      <main id="main" tabIndex={-1} className="outline-none flex-1 max-w-4xl mx-auto w-full px-4 py-10">
        {children}
      </main>
      {/* MyGee in guest mode for visitors (member mode if they're already signed in) */}
      <VentureChat />
    </div>
  );
}
