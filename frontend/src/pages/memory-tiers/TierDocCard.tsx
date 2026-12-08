import { Link } from 'react-router-dom';
import { useT } from '@ui-oracle/shared-ui';
import type { Tier, TierDoc } from '../../api/tiers';
import { SupersedeTrace } from '../../components/SupersedeTrace';
import { MoveMenu } from './MoveMenu';
import { dayOf } from './tiersModel';

/** One card per source_file: title, path · chunks · date, a short preview, and where it can move. */
export function TierDocCard({ doc, tiers, view, busy, onMove }: { doc: TierDoc; tiers: Tier[]; view: string; busy: boolean; onMove: (tier: Tier) => void }) {
  const t = useT();
  const day = dayOf(doc.created_at);
  return (
    <li className="flex items-start justify-between gap-4 rounded-xl border border-border bg-bg-card px-5 py-4">
      <div className="min-w-0">
        <Link to={`/doc/${encodeURIComponent(doc.id)}`} className="block truncate text-[17px] font-semibold leading-snug text-text-primary no-underline hover:text-accent">
          {doc.title || doc.source_file}
        </Link>
        <p className="mt-1 truncate font-mono text-xs text-text-muted" title={doc.source_file}>
          {doc.source_file} · {t('tiers.chunks', { count: doc.chunks })}{day && ` · ${day}`}
        </p>
        {doc.preview && <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-text-secondary">{doc.preview}</p>}
        {view === 'superseded' && doc.chain && doc.chain.length > 1 && <div className="mt-3 border-t border-border pt-3"><SupersedeTrace chain={doc.chain} /></div>}
      </div>
      <MoveMenu tiers={tiers} here={view === 'superseded' ? doc.tier : view} busy={busy} onMove={onMove} />
    </li>
  );
}
