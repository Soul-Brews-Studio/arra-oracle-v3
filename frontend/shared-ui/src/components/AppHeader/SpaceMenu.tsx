import { Fragment } from 'react';
import { useT, type TFunction } from '../../i18n';
import { hueOf, initials, type SpaceOption } from './space-options';

/** "1 note" / "2,003 notes", in the reader's language. */
export const notesOf = (docs: number, t: TFunction) => (!Number.isFinite(docs) ? '' : docs === 1 ? t('space.notes_one', { n: '1' }) : t('space.notes', { n: docs.toLocaleString() }));

/** The small square badge the list draws beside an organisation (the avatar row draws the round one). */
export function OrgBadge({ id, label }: { id: string; label: string }) {
  const h = hueOf(id);
  return (
    <span aria-hidden="true" className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[10px] font-semibold"
      style={{ background: `hsl(${h} 45% 22%)`, color: `hsl(${h} 70% 78%)`, border: `1px solid hsl(${h} 40% 34%)` }}>{initials(label)}</span>
  );
}

interface MenuProps { options: SpaceOption[]; currentId: string; cursor: number; onCursor: (i: number) => void; onPick: (id: string) => void; note?: string; wrap?: boolean }

/**
 * Where the list opens. Both pickers sit at the LEFT of their bar (the sidebar top, the header beside the brand), so the
 * list hangs from their left edge. Sidebar: exactly the sidebar's content width, so the drawer (overflow hidden) never
 * clips it and it never runs off the left of the screen. Header: up to 360 px, never wider than the screen.
 */
export const menuPlace = (wrap: boolean) => (wrap ? 'left-0 right-0 w-full' : 'left-0 w-[min(360px,calc(100vw-24px))]');

/**
 * The full list of spaces (#3110): every space with its role and note count, organisations under their own heading.
 * The avatar row opens it from "+N" when there are more spaces than avatars.
 */
export function SpaceMenu({ options, currentId, cursor, onCursor, onPick, note, wrap = false }: MenuProps) {
  const t = useT();
  const role = { self: t('space.role.self'), owner: t('space.role.owner'), joined: t('space.role.joined'), oracle: t('space.role.oracle') };
  return (
    <ul role="listbox" aria-label={t('space.list')} className={`absolute ${menuPlace(wrap)} top-[calc(100%+6px)] z-[60] overflow-hidden rounded-lg border border-border bg-bg-card p-1 shadow-[0_12px_32px_rgba(0,0,0,0.45)]`}>
      {options.map((o, i) => {
        const selected = o.id === currentId;
        const firstOracle = o.role === 'oracle' && options[i - 1]?.role !== 'oracle';
        return (
          <Fragment key={o.id}>
            {firstOracle && <li role="presentation" className="mt-1 border-t border-border px-2.5 pb-1 pt-2 text-[11px] uppercase tracking-wide text-text-secondary">{t('space.oracles')}</li>}
            <li
              role="option"
              aria-selected={selected}
              onMouseEnter={() => onCursor(i)}
              onClick={() => onPick(o.id)}
              className={`flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 text-[13px] ${i === cursor ? 'bg-white/[0.05]' : ''} ${selected ? 'text-accent' : 'text-text-primary'}`}
            >
              <span className="w-3 shrink-0 text-accent">{selected ? '✓' : ''}</span>
              {o.role === 'oracle' && <OrgBadge id={o.id} label={o.label} />}
              <span className="min-w-0 flex-1 truncate" title={o.label}>{o.label}</span>
              {(o.unconfirmed || o.role === 'owner' || o.role === 'joined') && <span className="shrink-0 rounded border border-border px-1.5 text-[11px] text-text-secondary">{o.unconfirmed ? t('space.unconfirmed') : o.expired ? t('space.expired') : role[o.role as 'owner' | 'joined']}</span>}
              <span className="shrink-0 whitespace-nowrap text-right text-[11px] text-text-secondary">{notesOf(o.docs, t)}</span>
            </li>
          </Fragment>
        );
      })}
      {note && <li role="presentation" data-space-note className="mt-1 break-words border-t border-border px-2.5 py-2 text-[11px] text-text-secondary">{note}</li>}
    </ul>
  );
}
