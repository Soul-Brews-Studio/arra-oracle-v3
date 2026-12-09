import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { UI, useT, ZEBRA_ROW } from '@ui-oracle/shared-ui';
import { currentOf, replacedDay } from '../../api/chain';
import type { Tier, TierDoc } from '../../api/tiers';
import { SupersedeTrace } from '../../components/SupersedeTrace';
import { MoveMenu } from './MoveMenu';
import { ARCHIVE, SUPERSEDED, dayOf, restoreTarget } from './tiersModel';

export interface CardActions {
  onMove: (tier: Tier) => void;
  onEdit: () => void;
  onDelete: () => void;
  onRestore: (to: string) => void;
}

interface Props extends CardActions { doc: TierDoc; tiers: Tier[]; view: string; busy: boolean; canMove: boolean }

const btn = `${UI.btn} cursor-pointer`;
const labelOf = (tiers: Tier[], key: string) => tiers.find((tier) => tier.key === key)?.label ?? key;

function Dot({ color }: { color: string }) {
  return <span aria-hidden="true" className="mr-2 inline-block size-2 rounded-full" style={{ background: color }} />;
}

function Frame({ side, children }: { side: ReactNode; children: ReactNode }) {
  return (
    // flex-wrap + overflow-wrap: on a phone the actions drop under the text, and a long unbroken word never widens the page
    <li className={`flex min-w-0 flex-wrap items-start justify-between gap-4 rounded-xl border border-border bg-bg-card px-5 py-4 sm:flex-nowrap ${ZEBRA_ROW}`}>
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">{children}</div>
      <div className="flex shrink-0 items-center gap-2">{side}</div>
    </li>
  );
}

function Path({ doc }: { doc: TierDoc }) {
  const t = useT();
  const day = dayOf(doc.created_at);
  return (
    <p className="mt-1 truncate font-mono text-xs text-text-muted" title={doc.source_file}>
      {doc.source_file} · {t('tiers.chunks', { count: doc.chunks })}{day && ` · ${day}`}
    </p>
  );
}

/** One card per source_file. Normal: Edit, Move to tier (only when people may move), Delete (a soft delete into Archive). Archive tab: Restore. Superseded tab: the trace, no moves (Paper S1-S3). */
export function TierDocCard({ doc, tiers, view, busy, canMove, onMove, onEdit, onDelete, onRestore }: Props) {
  const t = useT();

  if (view === ARCHIVE) {
    const to = restoreTarget(doc, tiers);
    const day = dayOf(doc.archived_at ?? null);
    return (
      <Frame side={<button type="button" disabled={busy} className={btn} onClick={() => onRestore(to)}>{t('tiers.restoreTo', { tier: labelOf(tiers, to) })}</button>}>
        <p className="mb-2 font-mono text-xs text-text-muted">
          <span aria-hidden="true" className="mr-2 inline-block size-2 rounded-full bg-text-muted" />
          {day ? t('tiers.archivedOn', { day }) : t('tiers.archived')}{doc.previous_tier && ` · ${t('tiers.cameFrom', { tier: labelOf(tiers, doc.previous_tier) })}`}
        </p>
        <Link to={`/doc/${encodeURIComponent(doc.id)}`} className="block truncate text-[17px] font-semibold leading-snug text-text-primary no-underline hover:text-accent">{doc.title || doc.source_file}</Link>
        <Path doc={doc} />
      </Frame>
    );
  }

  if (view === SUPERSEDED) {
    const next = currentOf(doc.chain);
    const was = tiers.find((tier) => tier.key === doc.tier);
    const day = replacedDay(doc.chain, doc.id);
    return (
      <Frame side={next && <Link to={`/doc/${encodeURIComponent(next.id)}`} className={`${btn} no-underline`}>{t('tiers.openNew')}</Link>}>
        <p className="mb-2 font-mono text-xs text-text-muted">
          {was && <Dot color={was.color} />}{t('tiers.was', { tier: was?.label ?? doc.tier })}{day && ` · ${t('tiers.replacedOn', { day })}`}
        </p>
        <Link to={`/doc/${encodeURIComponent(doc.id)}`} className="block truncate text-[17px] font-semibold leading-snug text-text-secondary hover:text-accent">
          {/* a span: index.css's unlayered `a { text-decoration: none }` beats a utility class on the link itself */}
          <span className="line-through decoration-text-muted">{doc.title || doc.source_file}</span>
        </Link>
        <Path doc={doc} />
        {doc.chain && doc.chain.length > 1 && <div className="mt-3"><SupersedeTrace chain={doc.chain} last={t('tiers.live')} /></div>}
      </Frame>
    );
  }

  return (
    <Frame side={(
      <>
        <button type="button" disabled={busy} className={btn} onClick={onEdit}>{t('tiers.editNote')}</button>
        {canMove && <MoveMenu tiers={tiers} here={view} busy={busy} onMove={onMove} />}
        <button type="button" disabled={busy} className={btn} onClick={onDelete}>{t('tiers.delete')}</button>
      </>
    )}>
      <Link to={`/doc/${encodeURIComponent(doc.id)}`} className="block truncate text-[17px] font-semibold leading-snug text-text-primary no-underline hover:text-accent">{doc.title || doc.source_file}</Link>
      <Path doc={doc} />
      {doc.preview && <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-text-secondary">{doc.preview}</p>}
    </Frame>
  );
}
