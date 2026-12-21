import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useT } from '../../i18n';
import { notesOf, SpaceMenu } from './SpaceMenu';
import { avatarRow, hueOf, initials, moveFocus, type SpaceOption } from './space-options';

/** The "all spaces" glyph on the Everything avatar: four dots, one per space. */
const AllGlyph = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" fill="currentColor">
    <circle cx="3.5" cy="3.5" r="2.25" /><circle cx="10.5" cy="3.5" r="2.25" /><circle cx="3.5" cy="10.5" r="2.25" /><circle cx="10.5" cy="10.5" r="2.25" />
  </svg>
);

const AVATAR = 'inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[11px] font-semibold leading-none transition-shadow focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const RING = 'ring-2 ring-accent ring-offset-2 ring-offset-bg-card';
/**
 * Header: the avatars scroll sideways inside this strip (p-1 keeps the ring and focus outline unclipped) while "+N" stays
 * outside it, always in view. `!`: index.css gives every element `scrollbar-width: thin` unlayered, which beats a plain
 * utility and drew an 11 px bar under the header row.
 */
export const SCROLLER = 'min-w-0 overflow-x-auto overscroll-x-contain p-1 [scrollbar-width:none]! [&::-webkit-scrollbar]:hidden';
const Scroller = ({ on, children }: { on: boolean; children: ReactNode }) => (on ? <div className={SCROLLER} data-space-scroller>{children}</div> : <>{children}</>);

interface RowProps {
  options: SpaceOption[];
  currentId: string;
  onPick: (id: string) => void;
  /** Sidebar: the row wraps inside the sidebar width. Header (default): one line that scrolls sideways inside itself. */
  wrap?: boolean;
}

/**
 * The Space picker as a row of avatars (Nat 2026-12-21: pick a space directly, not from a nested dropdown). Everything
 * first, then each space as a round avatar with its initials and colour; the chosen one wears an accent ring. More than
 * seven spaces: the rest sit behind "+N", which opens the full list. The avatars are radios in a radiogroup: arrow keys
 * move focus, Enter or Space picks (picking reloads the page, so an arrow alone never switches).
 */
export function SpaceAvatars({ options, currentId, onPick, wrap = false }: RowProps) {
  const t = useT();
  const { shown, hidden } = avatarRow(options, currentId);
  // roving tab stop, kept by id: the row grows when the organisations' counts arrive, and an index would go stale
  const [focusId, setFocusId] = useState<string | null>(null);
  const focusAt = shown.findIndex((o) => o.id === focusId);
  const focus = focusAt >= 0 ? focusAt : Math.max(0, shown.findIndex((o) => o.id === currentId));
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const onRowKey = (e: KeyboardEvent) => {
    const next = moveFocus(focus, e.key, shown.length);
    if (next === null) return;
    e.preventDefault();
    setFocusId(shown[next].id);
    buttons.current[next]?.focus();
  };
  const openMenu = () => { setCursor(Math.max(0, options.findIndex((o) => o.id === currentId))); setOpen((o) => !o); };
  const onMenuKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { setOpen(false); return; }
    if (!open) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(options.length - 1, c + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(0, c - 1)); }
    if (e.key === 'Enter') { e.preventDefault(); setOpen(false); onPick(options[cursor].id); }
  };

  return (
    <div ref={root} className="relative min-w-0 max-w-full font-sans" data-space-avatars>
      <div className={wrap ? 'flex flex-wrap items-center gap-2 p-1' : 'flex flex-nowrap items-center gap-2'}>
        <Scroller on={!wrap}>
          <div role="radiogroup" aria-label={t('space.list')} onKeyDown={onRowKey} className={wrap ? 'flex flex-wrap items-center gap-2' : 'flex flex-nowrap items-center gap-2'}>
            {shown.map((o, i) => {
              const selected = o.id === currentId;
              const name = `${o.label} · ${notesOf(o.docs, t)}`;
              const h = hueOf(o.id);
              const colour = o.id === 'all' ? undefined : { background: `hsl(${h} 45% 24%)`, color: `hsl(${h} 70% 80%)` };
              return (
                <button
                  key={o.id}
                  ref={(el) => { buttons.current[i] = el; }}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={name}
                  title={name}
                  tabIndex={i === focus ? 0 : -1}
                  data-space={o.id}
                  onFocus={() => setFocusId(o.id)}
                  onClick={() => onPick(o.id)}
                  className={`${AVATAR} ${o.id === 'all' ? 'border border-border bg-white/[0.06] text-text-primary' : ''} ${selected ? RING : ''}`}
                  style={colour}
                >
                  {o.id === 'all' ? <AllGlyph /> : initials(o.label)}
                </button>
              );
            })}
          </div>
        </Scroller>
        {hidden.length > 0 && (
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-label={t('space.more', { n: String(hidden.length) })}
            title={t('space.more', { n: String(hidden.length) })}
            onClick={openMenu}
            onKeyDown={onMenuKey}
            data-space-more
            className={`${AVATAR} border border-dashed border-border bg-transparent text-text-secondary hover:text-text-primary`}
          >
            +{hidden.length}
          </button>
        )}
      </div>
      {open && <SpaceMenu wrap={wrap} options={options} currentId={currentId} cursor={cursor} onCursor={setCursor} onPick={(id) => { setOpen(false); onPick(id); }} />}
    </div>
  );
}
