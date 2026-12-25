import { useCallback, useEffect, useRef, useState } from 'react';
import { useChromeLayout, useSidebarState, useStudioMode, useT } from '@ui-oracle/shared-ui';
import { KEY_GAP_MS, LAYOUT_SEQUENCE, MODE_SEQUENCE, START, arrowsBusy, holdsScroll, stepSequence } from './sequence';
import { playConfirm, playTick } from './sound';
import { ModeBurst } from './ModeBurst';
import { ShortcutHud } from './ShortcutHud';
import { useArrowMenuNav } from './arrow-nav';
import './mode-burst.css';

type Hud = { keys: readonly string[]; at: number; target: string } | null;

/**
 * Arrow shortcuts anywhere in Studio, with a progress hint, a sound and the burst: ↑ ↑ ↓ ↓ flips Oracle ↔ Advanced,
 * ← → ← → switches the menu between the sidebar and the top bar (Nat 2026-12-21: "ต้อง toggle sidebar"; 2026-12-22: no fold). A held key never counts; arrows a focused widget uses itself are left to it (arrowsBusy).
 */
export function ModeShortcut() {
  const t = useT();
  const [mode, setMode] = useStudioMode();
  const [layout, setLayout] = useChromeLayout();
  const [, sidebar, folded] = useSidebarState();
  useArrowMenuNav();   // ← → / ↑ ↓ move through the menu once a menu link has the focus
  const [burst, setBurst] = useState<string | null>(null);
  const [hud, setHud] = useState<Hud>(null);
  const seqMode = useRef(START);
  const seqLayout = useRef(START);
  const hudTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const now = useRef({ mode, layout, folded });
  now.current = { mode, layout, folded };
  useEffect(() => {
    const showHud = (next: Hud) => {
      setHud(next);
      if (hudTimer.current) clearTimeout(hudTimer.current);
      if (next) hudTimer.current = setTimeout(() => setHud(null), KEY_GAP_MS);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) { seqMode.current = START; seqLayout.current = START; return; }
      const at = performance.now();
      const m = arrowsBusy(e.target, 'vertical') ? { state: START, matched: false } : stepSequence(seqMode.current, e.key, at, MODE_SEQUENCE);
      const l = arrowsBusy(e.target, 'horizontal') ? { state: START, matched: false } : stepSequence(seqLayout.current, e.key, at, LAYOUT_SEQUENCE);
      if (holdsScroll(seqMode.current, m) || holdsScroll(seqLayout.current, l, 1)) e.preventDefault();
      seqMode.current = m.state;
      seqLayout.current = l.state;
      const { mode: curMode, layout: curLayout, folded: curFolded } = now.current;
      // what ← → ← → will do: switch the menu between the sidebar and the top bar (Nat 2026-12-22: "เปิด-ปิด sidebar
      // หรือเอา sidebar เป็น top bar ... ไม่ได้เป็นยืด"): never a fold to the narrow icon rail.
      const opens = curLayout !== 'sidebar';
      if (m.matched) {
        const next = curMode === 'advanced' ? 'oracle' : 'advanced';
        setMode(next);
        playConfirm(next === 'advanced');
        showHud(null);
        setBurst(next === 'advanced' ? t('settings.mode.advanced') : t('settings.mode.oracle'));
      } else if (l.matched) {
        if (opens) { setLayout('sidebar'); if (curFolded) sidebar({ type: 'toggle-collapsed' }); }
        else setLayout('header');
        playConfirm(opens);
        showHud(null);
        setBurst(opens ? t('shortcut.sidebarOpen') : t('shortcut.topBar'));
      } else if (m.state.at >= 2) {
        if (m.state.at === 3) playTick();
        showHud({ keys: MODE_SEQUENCE, at: m.state.at, target: curMode === 'advanced' ? t('settings.mode.oracle') : t('settings.mode.advanced') });
      } else if (l.state.at >= 2) {
        if (l.state.at === 3) playTick();
        showHud({ keys: LAYOUT_SEQUENCE, at: l.state.at, target: opens ? t('shortcut.sidebarOpen') : t('shortcut.topBar') });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); if (hudTimer.current) clearTimeout(hudTimer.current); };
  }, [setMode, setLayout, sidebar, t]);
  const done = useCallback(() => setBurst(null), []);
  return <>{hud && !burst && <ShortcutHud {...hud} />}{burst && <ModeBurst label={burst} onDone={done} />}</>;
}
