// ── Search: jump to any tool or page ──────────────────────────────────────────
// Opens from the header's search button or the "/" key (Ctrl/Cmd+K too).
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search } from "@/components/icons";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { TOOLS } from "@/lib/tools";
import { trackEvent } from "@/lib/funnel";

const PAGES: { label: string; href: string; keywords?: string }[] = [
  { label: "Home", href: "/dashboard", keywords: "dashboard score next step" },
  { label: "Packages and payments", href: "/credits", keywords: "buy top up mpesa card credits receipt" },
  { label: "Profile and settings", href: "/account/settings", keywords: "account profile" },
  { label: "All tools", href: "/tools" },
  { label: "Articles", href: "/insights", keywords: "insights blog" },
];

export function AppSearch({ founder }: { founder: boolean }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
      if ((e.key === "/" && !typing) || (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (href: string) => { setOpen(false); trackEvent("search_used", { to: href }); navigate(href); };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search tools and pages"
        className="h-10 min-w-10 px-2.5 rounded-lg flex items-center gap-1.5 border border-border bg-secondary/30 text-muted-foreground hover:text-accent transition-all"
        data-testid="app-search"
      >
        <Search className="h-4 w-4" />
        <kbd className="hidden lg:inline text-xs font-semibold border border-border rounded px-1">/</kbd>
      </button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Search tools and pages">
        <CommandInput aria-label="Search tools and pages" placeholder="Search tools and pages…" />
        <CommandList>
          <CommandEmpty>Nothing matches. Try “deck”, “investors” or “grant”.</CommandEmpty>
          {founder && (
            <CommandGroup heading="Tools">
              {TOOLS.map((t) => (
                <CommandItem key={t.slug} value={`${t.name} ${t.oneLine}`} onSelect={() => go(t.href)} className="min-h-11">
                  <span className="flex flex-col">
                    <span className="font-semibold">{t.name}</span>
                    <span className="text-xs text-muted-foreground">{t.oneLine}</span>
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          <CommandGroup heading="Pages">
            {PAGES.map((p) => (
              <CommandItem key={p.href} value={`${p.label} ${p.keywords ?? ""}`} onSelect={() => go(p.href)} className="min-h-11">
                {p.label}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
