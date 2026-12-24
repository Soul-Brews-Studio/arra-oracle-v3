import { useState } from 'react';
import { AppLink as Link, useT } from '@ui-oracle/shared-ui';
import { replacedCount, via, type ChainLink } from '../api/chain';
import { cardText } from '../utils/cardText';

/**
 * A supersede chain as the boxed trace of Paper S2 / T4, oldest first: each replaced note struck through, then
 * `→ date · "why" →`, ending on the note that is live. `last` names that end ("this note" under a search hit, "live" on a card).
 */
export function SupersedeTrace({ chain, heading, last }: { chain: ChainLink[]; heading?: string; last?: string }) {
  const t = useT();
  return (
    <div className="rounded-lg border border-cyan-400/25 bg-cyan-400/[0.04] px-4 py-3">
      <p className="mb-1.5 font-mono text-xs text-sky-400">{heading ?? t('trace.heading')}</p>
      <ol aria-label={t('trace.chain')} className="grid gap-1 text-[13px] text-text-secondary">
        {chain.map((link, i) => {
          const live = i === chain.length - 1;
          return (
            <li key={`${link.id}:${i}`} className="flex flex-wrap items-baseline gap-x-2">
              <Link to={`/doc/${encodeURIComponent(link.id)}`} title={link.source_file}
                className={`hover:text-accent ${live ? 'font-medium text-text-primary' : 'text-text-secondary'}`}>
                <span className={live ? '' : 'line-through decoration-text-muted'}>{cardText(link).title}</span>
              </Link>
              {live
                ? last && <span className="font-mono text-xs text-text-muted">· {last}</span>
                : <span className="font-mono text-xs text-text-muted">→ {via(link)}{via(link) && ' '}→</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Under a search result that replaced older notes: "replaced 2×", opening the trace. Nothing when it replaced none. */
export function ReplacedLine({ chain }: { chain?: ChainLink[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const count = replacedCount(chain);
  if (!chain || count === 0) return null;
  return (
    <div className="-mt-2 mb-4 px-1">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="cursor-pointer text-xs text-accent hover:underline">
        {t('trace.replaced', { count })} <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && <div className="mt-2"><SupersedeTrace chain={chain} heading={`${t('trace.replaced', { count })} · ${t('trace.heading')}`} last={t('trace.thisNote')} /></div>}
    </div>
  );
}
