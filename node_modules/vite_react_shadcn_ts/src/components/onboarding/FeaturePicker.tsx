import { CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { FEATURE_REGISTRY, type FeatureGroup } from "@/lib/feature-registry";

const GROUP_LABELS: Record<FeatureGroup, string> = {
  nav: "Workspace",
  agents: "AI Agents",
  toolbox: "Toolbox",
};

interface FeaturePickerProps {
  value: string[];
  onChange: (keys: string[]) => void;
}

// Pure controlled component -- no data fetching, no mutation -- so the same UI
// works both inside the onboarding wizard (LayoutOnboarding.tsx) and reopened
// standalone from the Dashboard's "Add Features" entry point.
export function FeaturePicker({ value, onChange }: FeaturePickerProps) {
  const toggle = (key: string) => {
    if (value.includes(key)) onChange(value.filter((k) => k !== key));
    else onChange([...value, key]);
  };

  const groups: FeatureGroup[] = ["nav", "agents", "toolbox"];

  return (
    <div className="space-y-6">
      {groups.map((group) => {
        const items = FEATURE_REGISTRY.filter((f) => f.group === group);
        if (!items.length) return null;
        return (
          <div key={group}>
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">
              {GROUP_LABELS[group]}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {items.map((item) => {
                const checked = item.alwaysOn || value.includes(item.key);
                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={item.alwaysOn}
                    onClick={() => toggle(item.key)}
                    className={cn(
                      "flex items-start gap-3 p-3 rounded-[8px] border-2 text-left transition-all",
                      checked ? "border-accent bg-accent/5" : "border-border hover:border-accent/30 hover:bg-muted/50",
                      item.alwaysOn ? "opacity-70 cursor-not-allowed" : "cursor-pointer"
                    )}
                  >
                    <div className={cn(
                      "h-8 w-8 rounded-[8px] flex items-center justify-center shrink-0",
                      checked ? "bg-accent text-black" : "bg-secondary"
                    )}>
                      <item.icon className="h-4 w-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold leading-tight">{item.label}</p>
                      {item.description && (
                        <p className="text-xs text-muted-foreground mt-0.5 leading-snug">{item.description}</p>
                      )}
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
