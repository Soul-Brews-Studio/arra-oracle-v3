import { useState } from 'react';
import { AppLink as Link, useT } from '@ui-oracle/shared-ui';
import { replacedCount, via, type ChainLink } from '../api/chain';

/** One chain as a trace line, oldest first: old title → (date · reason) → new title (like the Traces page). */
export function SupersedeTrace({ chain }: { chain: ChainLink[] }) {
  const t = useT();
  return (
    <ol aria-label={t('trace.chain')} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-text-secondary">
      {chain.map((link, i) => (
        <li key={`${link.id}:${i}`} className="flex min-w-0 items-center gap-2">
          <Link to={`/doc/${encodeURIComponent(link.id)}`} title={link.source_file}
            className={`max-w-[28ch] truncate no-underline hover:text-accent ${i === chain.length - 1 ? 'font-medium text-text-primary' : 'text-text-secondary'}`}>
            {link.title || link.source_file}
          </Link>
          {i < chain.length - 1 && (
            <span className="shrink-0 font-mono text-xs text-text-muted">→{via(link) && ` (${via(link)}) →`}</span>
          )}
        </li>
      ))}
    </ol>
  );
}

/** Under a search result that replaced older notes: "replaced 2×", opening the same trace. Nothing when it replaced none. */
export function ReplacedLine({ chain }: { chain?: ChainLink[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const count = replacedCount(chain);
  if (!chain || count === 0) return null;
  return (
    <div className="-mt-2 mb-4 px-6">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="cursor-pointer text-xs text-accent hover:underline">
        {t('trace.replaced', { count })} <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && <div className="mt-2"><SupersedeTrace chain={chain} /></div>}
    </div>
  );
}
