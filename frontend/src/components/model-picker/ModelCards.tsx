import { formatN, useT } from '@ui-oracle/shared-ui';
import type { PaletteCollection } from '../palette/collections';
import { MULTI } from './options';

/**
 * The model choice on the Search page as square boxes above the search box (Nat 2026-12-21: "ควรจะเป็นสี่เหลี่ยมๆ ด้านบนให้กดง่ายๆ
 * ... ให้เห็นง่ายๆ ว่ามันน่ากด"): each box names the model and its notes; the chosen one has an accent border and a check.
 */
export function ModelCards({ collections, value, onChange, multi = true }: { collections: PaletteCollection[]; value: string; onChange: (value: string) => void; multi?: boolean }) {
  const t = useT();
  const cards = collections.map((c) => ({ key: c.key, name: c.label, sub: typeof c.count === 'number' && Number.isFinite(c.count) ? t('search.model.notes', { n: formatN(c.count) }) : '' }));
  if (multi && cards.length > 1) cards.push({ key: MULTI, name: t('search.model.allName'), sub: t('search.model.allSub') });
  if (!cards.length) return null;
  return (
    <div role="radiogroup" aria-label={t('search.model.label')} className="flex flex-wrap gap-2" data-model-cards>
      {cards.map((c) => {
        const on = c.key === value;
        return (
          <button key={c.key} type="button" role="radio" aria-checked={on} data-key={c.key} onClick={() => onChange(c.key)}
            className={`min-w-[140px] cursor-pointer rounded-lg border px-3.5 py-2.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
              on ? 'border-accent bg-accent/10 ring-1 ring-accent' : 'border-border bg-bg-card hover:border-border-hover hover:bg-white/[0.04]'}`}>
            <span className={`flex items-center gap-1.5 text-[13px] font-semibold ${on ? 'text-accent' : 'text-text-primary'}`}>
              <span aria-hidden="true" className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border text-[9px] ${on ? 'border-accent bg-accent text-bg-primary' : 'border-border'}`}>{on ? '✓' : ''}</span>
              {c.name}
            </span>
            {c.sub && <span className="mt-0.5 block pl-5 text-[11px] text-text-secondary">{c.sub}</span>}
          </button>
        );
      })}
    </div>
  );
}
