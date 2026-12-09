import { useState } from "react";
import { CheckCircle2, ChevronDown } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import { useIsMobile } from "@/hooks/use-mobile";
import { FEATURE_REGISTRY, type FeatureGroup } from "@/lib/feature-registry";

const GROUP_LABELS: Record<FeatureGroup, string> = {
  nav: "Workspace",
  agents: "AI Agents",
  toolbox: "Toolbox",
};
// Groups with nothing visible (the Toolbox is inside the Deal Room for the MVP) are left out.
const GROUPS: FeatureGroup[] = (["nav", "agents", "toolbox"] as FeatureGroup[]).filter((g) => FEATURE_REGISTRY.some((f) => f.group === g));

interface FeaturePickerProps {
  value: string[];
  onChange: (keys: string[]) => void;
}

/** Number of selected features, counting always-on ones (for footers: "7 selected"). */
export function countSelectedFeatures(value: string[]) {
  return FEATURE_REGISTRY.filter((f) => f.alwaysOn || value.includes(f.key)).length;
}

// Pure controlled component — no data fetching — used by the first-login
// FeatureGate and the Dashboard's "Add features" sheet.
//   Phone:   group tabs + compact rows with a switch (≥ 56px tap targets),
//            descriptions one line with tap-to-expand.
//   Desktop: grouped card grid.
export function FeaturePicker({ value, onChange }: FeaturePickerProps) {
  const isMobile = useIsMobile();
  const [group, setGroup] = useState<FeatureGroup>("nav");
  const [expanded, setExpanded] = useState<string | null>(null);

  const setOn = (key: string, on: boolean) => {
    if (on && !value.includes(key)) onChange([...value, key]);
    if (!on && value.includes(key)) onChange(value.filter((k) => k !== key));
  };

  // "Switch all off / on": always-on features stay on either way.
  const toggleable = FEATURE_REGISTRY.filter((f) => !f.alwaysOn).map((f) => f.key);
  const allOn = toggleable.every((k) => value.includes(k));
  const bulk = (
    <div className="flex justify-end">
      <button
        type="button"
        onClick={() => onChange(allOn ? value.filter((k) => !toggleable.includes(k)) : Array.from(new Set([...value, ...toggleable])))}
        className="text-xs font-semibold text-muted-foreground hover:text-foreground underline underline-offset-2 min-h-[40px] px-2 -mr-2"
        data-testid="feature-bulk-toggle"
      >
        {allOn ? "Switch all off" : "Switch all on"}
      </button>
    </div>
  );

  if (isMobile) {
    const items = FEATURE_REGISTRY.filter((f) => f.group === group);
    return (
      <div>
        <div className="sticky top-0 z-10 bg-background pb-2 -mx-1 px-1" role="tablist" aria-label="Feature groups">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-[8px] bg-muted">
            {GROUPS.map((g) => {
              const total = FEATURE_REGISTRY.filter((f) => f.group === g).length;
              const on = FEATURE_REGISTRY.filter((f) => f.group === g && (f.alwaysOn || value.includes(f.key))).length;
              return (
                <button
                  key={g}
                  type="button"
                  role="tab"
                  aria-selected={group === g}
                  onClick={() => setGroup(g)}
                  className={cn(
                    "h-10 rounded-[6px] text-xs font-semibold transition-colors",
                    group === g ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
                  )}
                >
                  {GROUP_LABELS[g]} <span className="font-normal">{on}/{total}</span>
                </button>
              );
            })}
          </div>
          {bulk}
        </div>
        <ul className="divide-y" role="tabpanel" aria-label={GROUP_LABELS[group]}>
          {items.map((item) => {
            const checked = !!item.alwaysOn || value.includes(item.key);
            const open = expanded === item.key;
            return (
              <li key={item.key} className="py-2">
                <div className="flex items-center gap-3 min-h-[56px]">
                  <div className={cn("h-9 w-9 rounded-[8px] flex items-center justify-center shrink-0", checked ? "bg-accent text-black" : "bg-secondary")}>
                    <item.icon className="h-4 w-4" />
                  </div>
                  <button
                    type="button"
                    className="flex-1 min-w-0 text-left"
                    onClick={() => setExpanded(open ? null : item.key)}
                    aria-expanded={open}
                  >
                    <span className="flex items-center gap-1 text-sm font-semibold">
                      {item.label}
                      {item.description && <ChevronDown className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform", open && "rotate-180")} />}
                    </span>
                    {item.description && (
                      <span className={cn("block text-xs text-muted-foreground mt-0.5", !open && "truncate")}>
                        {item.alwaysOn ? "Always on. " : ""}{item.description}
                      </span>
                    )}
                  </button>
                  <Switch
                    checked={checked}
                    disabled={item.alwaysOn}
                    onCheckedChange={(on) => setOn(item.key, on)}
                    aria-label={`${checked ? "Hide" : "Show"} ${item.label}`}
                    className="shrink-0"
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="-mb-4">{bulk}</div>
      {GROUPS.map((g) => {
        const items = FEATURE_REGISTRY.filter((f) => f.group === g);
        if (!items.length) return null;
        return (
          <div key={g}>
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">{GROUP_LABELS[g]}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {items.map((item) => {
                const checked = !!item.alwaysOn || value.includes(item.key);
                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={item.alwaysOn}
                    aria-pressed={checked}
                    onClick={() => setOn(item.key, !checked)}
                    className={cn(
                      "flex items-start gap-3 p-3 rounded-[8px] border-2 text-left transition-all",
                      checked ? "border-accent bg-accent/5" : "border-border hover:border-accent/30 hover:bg-muted/50",
                      item.alwaysOn ? "opacity-70 cursor-not-allowed" : "cursor-pointer",
                    )}
                  >
                    <div className={cn("h-8 w-8 rounded-[8px] flex items-center justify-center shrink-0", checked ? "bg-accent text-black" : "bg-secondary")}>
                      <item.icon className="h-4 w-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold leading-tight">{item.label}</p>
                      {item.description && <p className="text-xs text-muted-foreground mt-0.5 leading-snug line-clamp-3">{item.description}</p>}
                    </div>
                    {checked && <CheckCircle2 className="h-4 w-4 text-accent shrink-0 mt-0.5" />}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
