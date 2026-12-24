import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { UI, formatD, useT, ZEBRA_ROW } from '@ui-oracle/shared-ui';
import { currentOf, replacedDay } from '../../api/chain';
import type { Tier, TierDoc } from '../../api/tiers';
import { SupersedeTrace } from '../../components/SupersedeTrace';
import { cardText, fileName, placeOf } from '../../utils/cardText';
import { MoveMenu, QUIET_ACTION } from './MoveMenu';
import { ARCHIVE, SUPERSEDED, dayOf, restoreTarget } from './tiersModel';

export interface CardActions {
  onMove: (tier: Tier) => void;
  onEdit: () => void;
  onDelete: () => void;
  onRestore: (to: string) => void;
}

/** `byName`: the list on screen was searched or sorted by the files' names, so each row says its own. */
interface Props extends CardActions { doc: TierDoc; tiers: Tier[]; view: string; busy: boolean; canMove: boolean; byName?: boolean }

// `!`: index.css's unlayered `a { color: inherit; text-decoration: none }` beats a utility class on a link itself.
const btn = `${UI.btn} cursor-pointer`;
const heading = 'line-clamp-2 text-[17px] font-semibold leading-snug hover:!text-accent';
/** `2026-12-08` in the reader's language. The day is already chosen, so it is written as UTC and never slips by one. */
const dayInWords = (day: string) => (day ? formatD(`${day}T00:00:00Z`, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
const labelOf = (tiers: Tier[], key: string) => tiers.find((tier) => tier.key === key)?.label ?? key;

function Dot({ color }: { color: string }) {
  return <span aria-hidden="true" className="mr-2 inline-block size-2 rounded-full" style={{ background: color }} />;
}

/** A note's row: its words, then one foot line with day, place and size at the left and what you can do with it at the right. */
function Row({ doc, byName, actions, children, below }: { doc: TierDoc; byName?: boolean; actions: ReactNode; children: ReactNode; below?: ReactNode }) {
  const t = useT();
  const facts = [dayInWords(dayOf(doc.created_at)), placeOf(doc.source_file), t('tiers.chunks', { count: doc.chunks }), byName && fileName(doc.source_file)];
  return (
    // overflow-wrap: a long unbroken word never widens the page
    <li className={`px-4 pb-2.5 pt-4 [overflow-wrap:anywhere] first:rounded-t-[11px] last:rounded-b-[11px] sm:px-5 ${ZEBRA_ROW}`}>
      {children}
      {/* the actions stay at the right, on a line of their own when there is no room for both; the whole path is one hover away, and on the note's own page */}
      <div className="mt-0.5 flex flex-wrap items-center justify-between gap-x-4">
        <p className="min-w-0 py-1.5 text-xs text-text-muted" title={doc.source_file}>{facts.filter(Boolean).join(' · ')}</p>
        {actions && <div className="-mr-2.5 ml-auto flex items-center">{actions}</div>}
      </div>
      {below && <div className="mb-1.5 mt-2">{below}</div>}
    </li>
  );
}

/** One row per source_file. Normal: Edit, Move to tier (only when people may move), Delete (a soft delete into Archive). Archive tab: Restore. Superseded tab: the trace, no moves (Paper S1-S3). */
export function TierDocCard({ doc, tiers, view, busy, canMove, byName, onMove, onEdit, onDelete, onRestore }: Props) {
  const t = useT();
  const { title, excerpt } = cardText(doc);
  const href = `/doc/${encodeURIComponent(doc.id)}`;

  if (view === ARCHIVE) {
    const to = restoreTarget(doc, tiers);
    const day = dayInWords(dayOf(doc.archived_at ?? null));
    return (
      <Row doc={doc} byName={byName} actions={<button type="button" disabled={busy} className={`${btn} mx-2.5`} onClick={() => onRestore(to)}>{t('tiers.restoreTo', { tier: labelOf(tiers, to) })}</button>}>
        <p className="mb-1 text-xs text-text-muted">
          <span aria-hidden="true" className="mr-2 inline-block size-2 rounded-full bg-text-muted" />
          {day ? t('tiers.archivedOn', { day }) : t('tiers.archived')}{doc.previous_tier && ` · ${t('tiers.cameFrom', { tier: labelOf(tiers, doc.previous_tier) })}`}
        </p>
        <Link to={href} className={`${heading} !text-text-primary`}>{title}</Link>
      </Row>
    );
  }

  if (view === SUPERSEDED) {
    const next = currentOf(doc.chain);
    const was = tiers.find((tier) => tier.key === doc.tier);
    const day = dayInWords(replacedDay(doc.chain, doc.id));
    return (
      <Row doc={doc} byName={byName} actions={next && <Link to={`/doc/${encodeURIComponent(next.id)}`} className={`${btn} mx-2.5`}>{t('tiers.openNew')}</Link>}
        below={doc.chain && doc.chain.length > 1 && <SupersedeTrace chain={doc.chain} last={t('tiers.live')} />}>
        <p className="mb-1 text-xs text-text-muted">
          {was && <Dot color={was.color} />}{t('tiers.was', { tier: was?.label ?? doc.tier })}{day && ` · ${t('tiers.replacedOn', { day })}`}
        </p>
        <Link to={href} className={`${heading} !text-text-secondary`}>{title}</Link>
      </Row>
    );
  }

  return (
    <Row doc={doc} byName={byName} actions={(
      <>
        <button type="button" disabled={busy} className={QUIET_ACTION} aria-label={`${t('tiers.editNote')}: ${title}`} onClick={onEdit}>{t('tiers.editNote')}</button>
        {canMove && <MoveMenu tiers={tiers} here={view} busy={busy} onMove={onMove} />}
        <button type="button" disabled={busy} className={`${QUIET_ACTION} hover:!text-danger-ink`} aria-label={`${t('tiers.delete')}: ${title}`} onClick={onDelete}>{t('tiers.delete')}</button>
      </>
    )}>
      <Link to={href} className={`${heading} !text-text-primary`}>{title}</Link>
      {excerpt && <p className="mt-1 line-clamp-2 max-w-[96ch] text-pretty text-sm leading-relaxed text-text-secondary">{excerpt}</p>}
    </Row>
  );
}
