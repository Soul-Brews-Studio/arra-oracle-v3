import {
  isBounded, memoryHeat, memoryPreview, memoryRank, percentText, rankTone,
  validTimeScore, validTimeWindow, type RankedMemory,
} from './memoryModel';
import { Chip, MeterBar, labelClass, panelClass, type Tone } from './ui';

const rankTones: Record<ReturnType<typeof rankTone>, Tone> = { good: 'good', fair: 'warn', poor: 'bad' };

/** One memory: preview, rank, provenance/heat/usage chips and its valid-time window. */
export function MemoryCard({ memory }: { memory: RankedMemory }) {
  const rank = memoryRank(memory);
  const validScore = validTimeScore(memory);
  const bounded = isBounded(memory);
  const usage = memory.confidence?.usageCount;
  return (
    <article className={`${panelClass} min-w-0 px-5 py-4`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h3 className="break-words font-mono text-sm font-bold text-white">{memory.title || memory.id}</h3>
          <p className="mt-1.5 text-xs leading-5 text-white/55">{memoryPreview(memory.content)}</p>
        </div>
        <Chip tone={rankTones[rankTone(rank)]} label={`Memory rank ${percentText(rank)}`}>rank {percentText(rank)}</Chip>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <Chip tone={memory.source ? 'accent' : 'warn'}>{memory.source ? `source ${memory.source}` : 'no source'}</Chip>
        <Chip>confidence {percentText(memory.confidence?.score ?? 0)}{memory.confidence?.label ? ` · ${memory.confidence.label}` : ''}</Chip>
        <Chip>heat {percentText(memoryHeat(memory))}</Chip>
        {usage !== undefined ? <Chip>recalls {usage}</Chip> : null}
        {memory.supersededAt ? <Chip tone="warn">superseded{memory.supersededReason ? ` · ${memory.supersededReason}` : ''}</Chip> : null}
      </div>

      <section aria-label="Memory valid-time" className="mt-3 rounded-lg border border-white/[0.06] px-3 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className={labelClass}>valid-time</div>
            <p className="mt-0.5 text-xs font-mono text-white/75">{validTimeWindow(memory)}</p>
          </div>
          <Chip tone={bounded ? 'warn' : 'accent'}>{bounded ? 'bounded' : 'open-ended'}</Chip>
        </div>
        <div className="mt-2.5">
          <MeterBar label="Valid-time fit" percent={validScore * 100} valueText={percentText(validScore)} />
        </div>
      </section>

      {memory.tags?.length ? (
        <div className="mt-3 flex flex-wrap gap-1" aria-label="Memory tags">
          {memory.tags.map((tag) => <Chip key={tag}>{tag}</Chip>)}
        </div>
      ) : null}
    </article>
  );
}
