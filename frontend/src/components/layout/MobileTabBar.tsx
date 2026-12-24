// ── Phone navigation ─────────────────────────────────────────────────────────
// Five fixed tabs, never a sideways scroll: Home · Agents · Funding · Investors · More.
// "Tools" and "More" open bottom sheets with big, labelled tiles. Each tab is at least
// 56px tall and clears the iPhone home bar. Shown below the md breakpoint only; tablets
// and desktops keep the pill or sidebar navigation.
import { Fragment, useState, type ElementType } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Award, BarChart3, BookOpen, Coins, LayoutDashboard, Layers2, LogOut, Menu, MessageCircle, Moon, Wrench } from "@/components/icons";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { HUMAN_LINK, HUMAN_LABEL } from "@/lib/contact";
import { navActive } from "@/lib/nav-active";

export interface TabItem { label: string; href: string; icon: ElementType; description?: string; /** shorter label for the tab bar */ short?: string }

interface Props {
  role?: string;
  /** every nav item the user may see (already filtered by their chosen features) */
  nav: TabItem[];
  /** AI agents (founders) */
  agents: TabItem[];
  themeLabel: string;
  onToggleTheme: () => void;
  onTour: () => void;
  onLogout: () => void;
}

/** "A1 · Deck Doctor" → "Deck Doctor" */
const short = (label: string) => label.replace(/^A\d+\s*·\s*/, "");
// Menus grouped by the job a founder is doing, not by product name.
const JOBS: { title: string; hrefs: string[] }[] = [
  { title: "Get ready", hrefs: ["/agent0", "/deck/review", "/simulation"] },
  { title: "Find investors and money", hrefs: ["/investor-agent", "/opportunities", "/market-intelligence", "/crm"] },
  { title: "Close the deal", hrefs: ["/term-sheet", "/toolbox", "/project"] },
  { title: "Get help", hrefs: ["/programme", "/portal", "/advisors", "/sessions", "/insights"] },
];
function byJob<T extends { href: string }>(items: T[]): { title: string; items: T[] }[] {
  const base = (h: string) => h.split("?")[0];
  const groups = JOBS.map((j) => ({ title: j.title, items: items.filter((i) => j.hrefs.includes(base(i.href))) }));
  const rest = items.filter((i) => !JOBS.some((j) => j.hrefs.includes(base(i.href))));
  if (rest.length) groups.push({ title: "Other", items: rest });
  return groups.filter((g) => g.items.length);
}


const Tab = ({ label, icon: Icon, active, onClick, href, testId }: { label: string; icon: ElementType; active: boolean; onClick?: () => void; href?: string; testId: string }) => {
  const inner = (
    <>
      <span className={cn("flex h-8 w-12 items-center justify-center rounded-full transition-colors", active ? "bg-primary/15 text-primary" : "text-muted-foreground")}>
        <Icon className="h-[22px] w-[22px]" />
      </span>
      <span className={cn("text-xs leading-none font-semibold", active ? "text-foreground" : "text-muted-foreground")}>{label}</span>
    </>
  );
  const cls = "flex flex-1 min-w-0 flex-col items-center justify-center gap-1 py-1.5 min-h-[56px] active:opacity-70";
  return href
    ? <Link to={href} className={cls} aria-current={active ? "page" : undefined} data-testid={testId} data-tour={`m-${testId}`}>{inner}</Link>
    : <button type="button" onClick={onClick} className={cls} aria-haspopup="dialog" data-testid={testId} data-tour={`m-${testId}`}>{inner}</button>;
};

export function MobileTabBar({ role, nav, agents, themeLabel, onToggleTheme, onTour, onLogout }: Props) {
  const { pathname, search } = useLocation();
  const isActive = (path: string, href: string) => navActive(path, search, href);
  const navigate = useNavigate();
  const [sheet, setSheet] = useState<"agents" | "more" | null>(null);
  const founder = role === "founder";

  const fixed = founder ? ["/dashboard", "/opportunities", "/market-intelligence"] : [];
  const primary: TabItem[] = founder
    ? [
        { label: "Home", href: "/dashboard", icon: LayoutDashboard },
        { label: "Funding", href: "/opportunities", icon: Award },
        { label: "Market", href: "/market-intelligence", icon: BarChart3 },
      ]
    : nav.slice(0, 3);
  const more = founder ? nav.filter((i) => !fixed.includes(i.href)) : nav.slice(3);
  const agentActive = agents.some((a) => isActive(pathname, a.href));
  const moreActive = more.some((m) => isActive(pathname, m.href)) || pathname === "/credits";

  const go = (href: string) => { setSheet(null); navigate(href); };


  const tile = ({ item }: { item: TabItem }) => (
    <button aria-current={isActive(pathname, item.href) ? "page" : undefined} type="button" onClick={() => go(item.href)} data-testid="sheet-tile"
      className={cn("flex items-start gap-3 rounded-xl border p-3.5 text-left min-h-[64px] active:scale-[0.99] transition",
        isActive(pathname, item.href) ? "border-primary/50 bg-primary/5" : "border-border bg-card")}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><item.icon className="h-5 w-5" /></span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold leading-tight">{short(item.label)}</span>
        {item.description && <span className="mt-0.5 block text-xs text-muted-foreground line-clamp-2">{item.description}</span>}
      </span>
    </button>
  );

  return (
    <>
      <nav
        className="md:hidden fixed inset-x-0 bottom-0 z-50 border-t border-border/60 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
        aria-label="Main"
        data-testid="mobile-tabbar"
      >
        <div className="flex items-stretch px-1">
          <Tab label={primary[0]?.short ?? primary[0]?.label ?? "Home"} icon={primary[0]?.icon ?? LayoutDashboard} href={primary[0]?.href ?? "/"} active={!!primary[0] && isActive(pathname, primary[0].href)} testId="tab-home" />
          {founder && agents.length > 0 && <Tab label="Tools" icon={Layers2} active={sheet === "agents" || agentActive} onClick={() => setSheet("agents")} testId="tab-agents" />}
          {primary.slice(1).map((p) => { const l = p.short ?? p.label; return <Tab key={p.href} label={l} icon={p.icon} href={p.href} active={isActive(pathname, p.href)} testId={`tab-${l.toLowerCase()}`} />; })}
          <Tab label="More" icon={Menu} active={sheet === "more" || moreActive} onClick={() => setSheet("more")} testId="tab-more" />
        </div>
      </nav>

      <Sheet open={sheet === "agents"} onOpenChange={(o) => setSheet(o ? "agents" : null)}>
        <SheetContent side="bottom" className="rounded-t-2xl max-h-[85dvh] overflow-y-auto pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]">
          <SheetHeader className="text-left"><SheetTitle>Your co-founder's tools</SheetTitle></SheetHeader>
          <div className="mt-4 space-y-4" data-testid="agents-sheet">
            {byJob(agents).map((g) => (
              <div key={g.title}>
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">{g.title}</p>
                <div className="grid gap-2.5">{g.items.map((a) => <Fragment key={a.href}>{tile({ item: a })}</Fragment>)}</div>
              </div>
            ))}
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={sheet === "more"} onOpenChange={(o) => setSheet(o ? "more" : null)}>
        <SheetContent side="bottom" className="rounded-t-2xl max-h-[85dvh] overflow-y-auto pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]">
          <SheetHeader className="text-left"><SheetTitle>More</SheetTitle></SheetHeader>
          <div className="mt-4 space-y-4" data-testid="more-sheet">
            {(founder ? byJob(more) : [{ title: role === "investor" ? "Market" : role === "programme" ? "Your programme" : "More", items: more }]).map((g) => (
              <div key={g.title}>
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">{g.title}</p>
                <div className="grid grid-cols-2 gap-2.5">
                  {g.items.map((m) => (
                    <button aria-current={isActive(pathname, m.href) ? "page" : undefined} key={m.href} type="button" onClick={() => go(m.href)}
                      className={cn("flex flex-col items-start gap-2 rounded-xl border p-3.5 min-h-[76px] text-left", isActive(pathname, m.href) ? "border-primary/50 bg-primary/5" : "border-border bg-card")}>
                      <m.icon className="h-5 w-5 text-primary" /><span className="text-sm font-semibold">{short(m.label)}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            {founder && (
              <button type="button" onClick={() => go("/credits")} className="flex flex-col items-start gap-2 rounded-xl border border-border bg-card p-3.5 min-h-[76px] text-left">
                <Coins className="h-5 w-5 text-primary" /><span className="text-sm font-semibold">Packages</span>
              </button>
            )}
            <button type="button" onClick={() => go("/tools")} className="flex flex-col items-start gap-2 rounded-xl border border-border bg-card p-3.5 min-h-[76px] text-left">
              <Wrench className="h-5 w-5 text-primary" /><span className="text-sm font-semibold">All tools</span>
            </button>
          </div>
          <div className="mt-4 divide-y rounded-xl border">
            <a href={HUMAN_LINK} target="_blank" rel="noreferrer" className="flex items-center gap-3 px-4 min-h-[52px] text-sm font-medium">
              <MessageCircle className="h-5 w-5 text-[#25D366]" /> {HUMAN_LABEL}
            </a>
            <button type="button" onClick={onToggleTheme} className="flex w-full items-center gap-3 px-4 min-h-[52px] text-sm font-medium">
              <Moon className="h-5 w-5 text-muted-foreground" /> Theme: {themeLabel}
            </button>
            <button type="button" onClick={() => { setSheet(null); onTour(); }} className="flex w-full items-center gap-3 px-4 min-h-[52px] text-sm font-medium">
              <BookOpen className="h-5 w-5 text-muted-foreground" /> Show me around
            </button>
            <button type="button" onClick={() => { setSheet(null); onLogout(); }} className="flex w-full items-center gap-3 px-4 min-h-[52px] text-sm font-medium text-destructive">
              <LogOut className="h-5 w-5" /> Sign out
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
