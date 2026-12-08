import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import {
  TrendingUp, Users, Globe, Heart, Building2, CheckCircle2,
} from "@/components/icons";
import { useToast } from "@/hooks/use-toast";

export interface PersonaOption {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  lookingFor: string[];
  icon: React.ElementType;
  color: string;
}

const PERSONAS: PersonaOption[] = [
  {
    id: "VC",
    label: "Venture Capital",
    shortLabel: "VC",
    description: "Institutional fund seeking 10x+ returns in 7–10 years.",
    lookingFor: ["Scalable model", "Large TAM", "Strong tech moat", "Repeat founders"],
    icon: TrendingUp,
    color: "text-blue-500",
  },
  {
    id: "Angel",
    label: "Angel Investor",
    shortLabel: "Angel",
    description: "Individual HNW investor writing $10K–$500K checks, often sector agnostic.",
    lookingFor: ["Founder story", "Execution speed", "Early traction", "Warm intro"],
    icon: Users,
    color: "text-brand-500",
  },
  {
    id: "DFI",
    label: "Development Finance",
    shortLabel: "DFI",
    description: "IFC, AfDB, OPIC — patient capital for development impact at scale.",
    lookingFor: ["Job creation", "Financial inclusion", "ESG reporting", "Blended finance"],
    icon: Globe,
    color: "text-green-500",
  },
  {
    id: "Grant",
    label: "Grant / Foundation",
    shortLabel: "Grant",
    description: "Non-dilutive capital from foundations, governments, or innovation challenges.",
    lookingFor: ["Social impact", "Theory of change", "Non-profit or hybrid model", "Metrics"],
    icon: Building2,
    color: "text-purple-500",
  },
  {
    id: "Impact",
    label: "Impact Investor",
    shortLabel: "Impact",
    description: "Returns + measurable social/environmental impact. Blended finance friendly.",
    lookingFor: ["SDG alignment", "Impact KPIs", "Community benefit", "Sustainability"],
    icon: Heart,
    color: "text-rose-500",
  },
];

interface PersonaSelectorProps {
  currentPersona?: string | null;
  onSelect?: (persona: string) => void;
  compact?: boolean;
}

export function PersonaSelector({ currentPersona, onSelect, compact = false }: PersonaSelectorProps) {
  const [selected, setSelected] = useState<string>(currentPersona ?? "");
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const mutation = useMutation({
    mutationFn: (persona: string) =>
      apiClient.put("/personalization/profile", { investor_persona: persona }),
    onSuccess: (_, persona) => {
      queryClient.invalidateQueries({ queryKey: ["personalizationProfile"] });
      toast({ title: "Investor persona updated", description: `Target investor: ${persona}` });
      onSelect?.(persona);
    },
    onError: () => {
      toast({ title: "Failed to save", variant: "destructive" });
    },
  });

  const handleSelect = (id: string) => {
    setSelected(id);
    mutation.mutate(id);
  };

  return (
    <div className={cn("grid gap-3", compact ? "grid-cols-5" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3")}>
      {PERSONAS.map((p) => {
        const isSelected = selected === p.id;
        const Icon = p.icon;
        return (
          <button
            key={p.id}
            onClick={() => handleSelect(p.id)}
            className={cn(
              "relative p-4 rounded-[8px] border-2 text-left transition-all focus:outline-none",
              isSelected
                ? "border-[hsl(var(--accent))] bg-[hsl(var(--accent))]/8 shadow-[0_0_0_3px_hsl(var(--accent)/0.2)]"
                : "border-border bg-card hover:border-primary/40",
              compact && "p-3"
            )}
          >
            {isSelected && (
              <CheckCircle2 className="h-4 w-4 text-[hsl(var(--accent))] absolute top-2.5 right-2.5" />
            )}
            <div className={cn("flex items-center gap-2 mb-2", compact && "mb-1")}>
              <div className={cn("h-8 w-8 rounded-lg bg-muted flex items-center justify-center", compact && "h-6 w-6")}>
                <Icon className={cn("h-4 w-4", p.color, compact && "h-3 w-3")} />
              </div>
              <span className={cn("font-semibold text-sm", compact && "text-xs")}>
                {compact ? p.shortLabel : p.label}
              </span>
            </div>
            {!compact && (
              <>
                <p className="text-xs text-muted-foreground mb-2 leading-snug">{p.description}</p>
                <div className="flex flex-wrap gap-1">
                  {p.lookingFor.map((tag) => (
                    <span
                      key={tag}
                      className="text-[10px] px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
