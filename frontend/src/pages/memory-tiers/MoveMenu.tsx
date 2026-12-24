import { useEffect, useRef, useState } from 'react';
import { UI, useT } from '@ui-oracle/shared-ui';
import type { Tier } from '../../api/tiers';
import { moveTargets } from './tiersModel';

/** What you can do with a note, on every row down the page: text only, always there (no hover needed); the box shows on hover. */
export const QUIET_ACTION = `${UI.btnGhost} cursor-pointer px-2.5 !text-text-muted hover:!text-text-primary`;

/** "Move to tier ▾": every tier that is on, the current one marked "here now" (Paper T2). */
export function MoveMenu({ tiers, here, busy, onMove }: { tiers: Tier[]; here: string; busy: boolean; onMove: (tier: Tier) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<Tier | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    const esc = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  return (
    <div ref={box} className="relative shrink-0">
      <button type="button" aria-haspopup="menu" aria-expanded={open} disabled={busy} onClick={() => setOpen((o) => !o)}
        className={`${QUIET_ACTION} ${open ? 'btn-active !text-text-primary' : ''}`}>
        {t('tiers.moveTo')} <span aria-hidden="true" className="text-[10px]">▾</span>
      </button>
      {open && (
        // on a phone the button stands at the left of its line, so the menu opens to the right there
        <div role="menu" className="absolute left-0 top-full z-20 mt-1.5 w-56 sm:left-auto sm:right-0 rounded-lg border border-border bg-bg-secondary p-1.5 shadow-xl">
          {moveTargets(tiers, here).map(({ tier, here: current }) => (
            <button key={tier.key} type="button" role="menuitem" disabled={current}
              onMouseEnter={() => setPick(tier)} onFocus={() => setPick(tier)}
              onClick={() => { setOpen(false); onMove(tier); }}
              className={`flex w-full items-center rounded-md px-2.5 py-2 text-left text-sm ${current ? 'cursor-default text-text-muted' : 'cursor-pointer text-text-primary hover:bg-accent/10'}`}>
              <span aria-hidden="true" className="mr-2.5 inline-block size-2 shrink-0 rounded-full" style={{ background: tier.color }} />
              <span className="truncate">{tier.label}{current && <span className="text-text-muted"> · {t('tiers.hereNow')}</span>}</span>
            </button>
          ))}
          <p className="mt-1 border-t border-border px-2.5 pb-1 pt-2 font-mono text-[11px] leading-4 text-text-muted">
            {t('tiers.writes', { tier: pick?.key ?? '<key>' })}
          </p>
        </div>
      )}
    </div>
  );
}
