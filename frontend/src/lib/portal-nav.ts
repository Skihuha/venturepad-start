// ── The portal's sections (pure): the page's tabs and the side menu share them ──
import { BarChart3, CalendarDays, LayoutDashboard, ListChecks, Building2, Users } from "@/components/icons";
import type { CohortRole } from "@/lib/cohort";

export function portalNav(cohort: string, role: CohortRole) {
  const at = (section: string) => `/portal/${cohort}/${section}`;
  return [
    { section: "today", label: "Today", icon: LayoutDashboard }, { section: "startups", label: "Startups", icon: Building2 }, { section: "programme", label: "Plan", icon: ListChecks },
    { section: "sessions", label: "Sessions", icon: CalendarDays }, ...(role === "admin" ? [{ section: "people", label: "People", icon: Users }] : []),
    ...(role === "admin" ? [{ section: "report", label: "Report", icon: BarChart3 }] : []),
  ].map((x) => ({ ...x, href: at(x.section) }));
}
