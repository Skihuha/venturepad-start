// ── The Simulator's start page: what you'll be asked and how you're scored ───
import { useState } from "react";
import { ChevronDown } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { SimGuide } from "@/lib/sim-room";
import { SIM_SAMPLE_RESULT, SIM_SCORING } from "@/content/sim-examples";
import { ExampleTag } from "./PitchExample";

/** The areas for the chosen stage, in meeting order. Tap one for a question and what a strong answer has. */
export function WhatYoullBeAsked({ guide, stageLabel }: { guide?: SimGuide; stageLabel: string }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!guide?.areas.length) return null;
  const max = Math.max(...guide.areas.map((a) => a.weight));
  return (
    <Card className="p-4 sm:p-5" data-testid="sim-areas">
      <h3 className="font-semibold">What you'll be asked at {stageLabel}</h3>
      <p className="mt-1 text-sm text-muted-foreground">Up to {guide.questions} questions, starting with what you do. The longer the bar, the more it counts. Tap one to see a question.</p>
      <ul className="mt-3 divide-y divide-border">
        {guide.areas.map((a) => (
          <li key={a.key}>
            <button type="button" onClick={() => setOpen(open === a.key ? null : a.key)} aria-expanded={open === a.key} className="flex w-full min-h-[48px] items-center gap-3 py-2 text-left">
              <span className="w-[42%] shrink-0 text-sm font-semibold leading-snug">{a.label}</span>
              <span aria-hidden className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-accent" style={{ width: `${(a.weight / max) * 100}%` }} /></span>
              <span className="w-10 shrink-0 text-right text-sm font-semibold tabular-nums">{a.weight}%</span>
              <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open === a.key && "rotate-180")} />
            </button>
            {open === a.key && (
              <div className="pb-4 text-sm">
                <p className="font-semibold">“{a.question}”</p>
                <p className="mt-2 text-muted-foreground">A strong answer has:</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">{a.strong.map((s) => <li key={s}>{s}</li>)}</ul>
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function HowYoureScored({ defaultOpen }: { defaultOpen: boolean }) {
  const r = SIM_SAMPLE_RESULT;
  return (
    <details className="group rounded-lg border bg-card" open={defaultOpen || undefined} data-testid="sim-scoring">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between px-4 sm:px-5 font-semibold">
        How you're scored, with an example <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <div className="grid gap-6 p-4 pt-0 sm:p-5 sm:pt-0 md:grid-cols-2">
        <div>
          <p className="text-sm font-semibold">Every answer is rated</p>
          <ul className="mt-2 space-y-1.5 text-sm">
            {SIM_SCORING.scale.map((s) => <li key={s.n} className="flex gap-3"><span className="w-20 shrink-0 font-semibold">{s.word}</span><span className="text-muted-foreground">{s.what}</span></li>)}
          </ul>
          <p className="mt-4 text-sm font-semibold">Then it becomes a score out of 100</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">{SIM_SCORING.rules.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
        <div className="rounded-lg border border-border p-4">
          <div className="flex items-center justify-between gap-2"><p className="text-sm font-semibold">What you get at the end</p><ExampleTag /></div>
          <p className="mt-2 flex items-baseline gap-2"><span className="text-4xl font-semibold tabular-nums">{r.score}</span><span className="text-sm text-muted-foreground">out of 100 · {r.outcome} · {r.stage}</span></p>
          <ul className="mt-3 space-y-2">
            {r.areas.map((a) => (
              <li key={a.label} className="text-sm">
                <span className="flex justify-between gap-2"><span>{a.label}</span><span className="font-semibold tabular-nums">{a.score}</span></span>
                <span aria-hidden className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted"><span className={cn("block h-full rounded-full", a.score >= 70 ? "bg-emerald-500" : a.score >= 50 ? "bg-brand-500" : "bg-red-500")} style={{ width: `${a.score}%` }} /></span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm"><b>The memo to their partners:</b> <span className="text-muted-foreground">“{r.memo}”</span></p>
          <p className="mt-2 text-sm"><b>Practise this first:</b> <span className="text-muted-foreground">{r.practise}</span></p>
        </div>
      </div>
    </details>
  );
}
