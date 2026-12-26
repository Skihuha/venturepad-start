// ── The menu on the left (computers and tablets) ─────────────────────────────
// Every tool one press away, grouped by job (lib/nav-groups.ts), with MyGee's
// chat at the bottom so nothing floats over the page. Closed, it shows icons
// with their names on hover and focus. Phones use MobileTabBar instead.
import type { ElementType } from "react";
import { Link, useLocation } from "react-router-dom";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";
import { GAvatar } from "@/components/g/GAvatar";
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, useSidebar } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { navActive } from "@/lib/nav-active";
import { cn } from "@/lib/utils";

export interface SideItem { label: string; href: string; icon: ElementType; key?: string }
export interface SideGroup { title?: string; items: SideItem[] }

const ROW = "flex min-h-9 w-full items-center gap-3 rounded-lg px-3 text-left text-sm transition-colors [@media(pointer:coarse)]:min-h-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function SideNav({ home, groups }: { home: string; groups: SideGroup[] }) {
  const { pathname, search } = useLocation();
  const { state } = useSidebar();
  const closed = state === "collapsed";
  const hrefs = groups.flatMap((g) => g.items.map((i) => i.href));
  const askGee = () => window.dispatchEvent(new CustomEvent("vp:gee-ask"));

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      <SidebarHeader className={cn("h-16 justify-center py-0", closed ? "items-center px-2" : "px-5")}>
        {!closed && (
          <Link to={home} aria-label="VenturePrep home" className="inline-flex min-h-10 items-center self-start transition-opacity hover:opacity-80">
            <VenturePrepLogo size="md" />
          </Link>
        )}
      </SidebarHeader>
      <SidebarContent className="gap-0 px-2 pb-2">
        <nav aria-label="Main">
          {groups.map((g, n) => (
            <div key={g.title ?? n} className={cn(n > 0 && (closed ? "mt-2 border-t border-sidebar-border pt-2" : "mt-3"))}>
              {g.title && <p className={closed ? "sr-only" : "px-3 pb-1 text-xs font-medium text-muted-foreground"}>{g.title}</p>}
              <ul>
                {g.items.map((i) => {
                  const active = navActive(pathname, search, i.href, hrefs);
                  const link = (
                    <Link to={i.href} aria-current={active ? "page" : undefined} aria-label={closed ? i.label : undefined}
                      data-tour={`nav-${i.key ?? i.label.toLowerCase().replace(/\s+/g, "-")}`}
                      className={cn(ROW, closed && "justify-center px-0", active ? "bg-accent/15 font-semibold text-accent" : "text-foreground/80 hover:bg-foreground/5 hover:text-foreground")}>
                      <i.icon className="h-[18px] w-[18px] shrink-0" />
                      {!closed && <span className="truncate">{i.label}</span>}
                    </Link>
                  );
                  return (
                    <li key={i.href}>
                      {closed ? <Tooltip><TooltipTrigger asChild>{link}</TooltipTrigger><TooltipContent side="right">{i.label}</TooltipContent></Tooltip> : link}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border p-2">
        <button type="button" onClick={askGee} data-tour="venture-chat" data-testid="side-chat" aria-label="Open chat with MyGee"
          className={cn(ROW, "min-h-11 font-medium hover:bg-foreground/5", closed && "justify-center px-0")}>
          <GAvatar size="sm" />
          {!closed && <span>Chat with MyGee</span>}
        </button>
      </SidebarFooter>
    </Sidebar>
  );
}
