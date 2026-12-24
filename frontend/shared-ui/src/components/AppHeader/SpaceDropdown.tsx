import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useT } from '../../i18n';
import { OrgBadge, SpaceMenu } from './SpaceMenu';
import type { SpaceOption } from './space-options';

const CHIP = 'flex max-w-[220px] items-center gap-2 rounded-md border border-border bg-bg-card px-2.5 py-1 text-[12px] text-text-primary';

/**
 * The Space picker as a chip that opens the list (#3110). Back from the avatar row (Nat 2026-12-21: "แย่เลย ไม่ดีเลย": a row of
 * initials says nothing and was cut off by the host chip). The chip names the current space; the list (SpaceMenu) names every
 * space with its count.
 */
export function SpaceDropdown({ options, currentId, onPick, note, wrap = false }: { note?: string; options: SpaceOption[]; currentId: string; onPick: (id: string) => void; wrap?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.id === currentId) ?? options[0];
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const pick = (id: string) => { setOpen(false); onPick(id); };
  const show = () => { setCursor(Math.max(0, options.indexOf(current))); setOpen(true); };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { setOpen(false); return; }
    if (!open && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown')) { e.preventDefault(); show(); return; }
    if (!open) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(options.length - 1, c + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(0, c - 1)); }
    if (e.key === 'Enter') { e.preventDefault(); pick(options[cursor].id); }
  };
  return (
    <div ref={root} className={`relative font-sans ${wrap ? 'w-full' : ''}`} onKeyDown={onKey} data-space-picker>
      <button type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={t('space.current', { space: current.label })}
        onClick={() => (open ? setOpen(false) : show())}
        className={`${CHIP} cursor-pointer transition-colors hover:border-border-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent`}>
        {current.role === 'oracle' ? <OrgBadge id={current.id} label={current.label} /> : <span className="text-text-secondary">{t('space.label')}</span>}
        <span className="truncate font-medium">{current.label}</span>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className={`shrink-0 text-text-secondary transition-transform duration-150 ${open ? 'rotate-180' : ''}`}><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && <SpaceMenu note={note} options={options} currentId={current.id} cursor={cursor} onCursor={setCursor} onPick={pick} wrap={wrap} />}
    </div>
  );
}
