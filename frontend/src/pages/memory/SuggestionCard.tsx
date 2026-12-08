import type { ReactNode } from 'react';
import {
  confidenceContext, confidenceTier, docPreview, isLlmSource, percent, sourceLabel,
  type ConsolidationDoc, type ConsolidationSuggestion,
} from './consolidationModel';
import { Chip, StatTile, labelClass, panelClass, type Tone } from './ui';

const tierTones: Record<ReturnType<typeof confidenceTier>, Tone> = { high: 'good', medium: 'warn', low: 'muted' };

function DocBlock({ label, doc }: { label: string; doc: ConsolidationDoc }) {
  return (
    <div className="min-w-0 rounded-lg border border-white/[0.06] bg-white/[0.02] px-4 py-3">
      <div className={labelClass}>{label}</div>
      <h3 className="mt-1.5 break-words font-mono text-sm font-bold text-white">{doc.title}</h3>
      <p className="mt-1.5 line-clamp-3 text-xs text-white/50">{docPreview(doc)}</p>
      <p className="mt-2 break-all font-mono text-[10px] text-white/30">{doc.id}</p>
    </div>
  );
}

/** One pending supersede suggestion: original vs. suggested doc, why, and the review actions. */
export function SuggestionCard({ item, actions }: { item: ConsolidationSuggestion; actions: ReactNode }) {
  return (
    <article className={`${panelClass} px-5 py-4`}>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip tone={tierTones[confidenceTier(item.confidence)]}>{percent(item.confidence)} confidence</Chip>
            <Chip tone={isLlmSource(item) ? 'accent' : 'muted'}>{sourceLabel(item)}</Chip>
          </div>
          <p className="mt-2 text-[11px] font-mono text-white/40">{confidenceContext(item)}</p>
          <div className="mt-2.5">
            <div className={labelClass}>Review reason</div>
            <p className="mt-1 max-w-3xl text-xs text-white/60">{item.reason}</p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>
      </div>
      <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_auto_1fr] lg:items-stretch">
        <DocBlock label="Original doc" doc={item.original} />
        <div className="flex items-center justify-center text-[11px] font-mono text-white/35" aria-hidden="true">superseded by →</div>
        <DocBlock label="Suggested supersede" doc={item.suggested} />
      </div>
    </article>
  );
}

export function QueueSummary({ pending, high, avg }: { pending: number; high: number; avg: number }) {
  return (
    <section className="grid grid-cols-3 gap-3" aria-label="Queue summary">
      <StatTile label="Pending" value={pending} tone="accent" />
      <StatTile label="High confidence" value={high} detail="≥ 85%" tone="good" />
      <StatTile label="Average confidence" value={percent(avg)} />
    </section>
  );
}
