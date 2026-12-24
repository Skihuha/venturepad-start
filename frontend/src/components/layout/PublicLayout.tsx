import { Link } from "react-router-dom";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";
import { VentureChatLazy as VentureChat } from "@/components/layout/VentureChatLazy";

const FOOTER: [string, string][] = [["Investors by country", "/investors"], ["African funding data", "/africa-funding"], ["Seed round size", "/seed-round-size"], ["Funding calls", "/funding-calls"], ["Events", "/events"], ["Guides", "/guides"], ["Tools", "/tools"], ["About", "/about"], ["Terms", "/terms"], ["Privacy", "/privacy"]];

export function PublicLayout({ children, footer = false }: { children: React.ReactNode; footer?: boolean }) {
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
      {footer && (
        <footer className="border-t border-border/40 px-4 pt-8 pb-28">
          <nav aria-label="More from VenturePrep" className="max-w-4xl mx-auto flex flex-wrap gap-x-5">
            {FOOTER.map(([l, to]) => <Link key={to} to={to} className="inline-flex min-h-10 items-center text-sm text-muted-foreground hover:text-foreground">{l}</Link>)}
          </nav>
          <p className="max-w-4xl mx-auto mt-4 text-xs text-muted-foreground">VenturePrep helps founders in Africa find investors who back startups like theirs, and get their deck and pitch ready. Information, not investment advice.</p>
        </footer>
      )}
      {/* MyGee in guest mode for visitors (member mode if they're already signed in) */}
      <VentureChat />
    </div>
  );
}
