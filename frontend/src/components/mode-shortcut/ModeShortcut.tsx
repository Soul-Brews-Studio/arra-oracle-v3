import { useCallback, useEffect, useRef, useState } from 'react';
import { useChromeLayout, useStudioMode, useT } from '@ui-oracle/shared-ui';
import { KEY_GAP_MS, LAYOUT_SEQUENCE, MODE_SEQUENCE, START, arrowsBusy, holdsScroll, stepSequence } from './sequence';
import { playConfirm, playTick } from './sound';
import { ModeBurst } from './ModeBurst';
import { ShortcutHud } from './ShortcutHud';
import './mode-burst.css';

type Hud = { keys: readonly string[]; at: number; target: string } | null;

/**
 * Arrow shortcuts anywhere in Studio, with a progress hint, a sound and the burst: ↑ ↑ ↓ ↓ flips Oracle ↔ Advanced,
 * ← → ← → flips sidebar ↔ header. A held key never counts; arrows a focused widget uses itself are left to it (arrowsBusy).
 */
export function ModeShortcut() {
  const t = useT();
  const [mode, setMode] = useStudioMode();
  const [layout, setLayout] = useChromeLayout();
  const [burst, setBurst] = useState<string | null>(null);
  const [hud, setHud] = useState<Hud>(null);
  const seqMode = useRef(START);
  const seqLayout = useRef(START);
  const hudTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const now = useRef({ mode, layout });
  now.current = { mode, layout };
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
      const { mode: curMode, layout: curLayout } = now.current;
      if (m.matched) {
        const next = curMode === 'advanced' ? 'oracle' : 'advanced';
        setMode(next);
        playConfirm(next === 'advanced');
        showHud(null);
        setBurst(next === 'advanced' ? t('settings.mode.advanced') : t('settings.mode.oracle'));
      } else if (l.matched) {
        const next = curLayout === 'sidebar' ? 'header' : 'sidebar';
        setLayout(next);
        playConfirm(next === 'sidebar');
        showHud(null);
        setBurst(next === 'sidebar' ? t('settings.chrome.sidebar') : t('settings.chrome.header'));
      } else if (m.state.at >= 2) {
        if (m.state.at === 3) playTick();
        showHud({ keys: MODE_SEQUENCE, at: m.state.at, target: curMode === 'advanced' ? t('settings.mode.oracle') : t('settings.mode.advanced') });
      } else if (l.state.at >= 2) {
        if (l.state.at === 3) playTick();
        showHud({ keys: LAYOUT_SEQUENCE, at: l.state.at, target: curLayout === 'sidebar' ? t('settings.chrome.header') : t('settings.chrome.sidebar') });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); if (hudTimer.current) clearTimeout(hudTimer.current); };
  }, [setMode, setLayout, t]);
  const done = useCallback(() => setBurst(null), []);
  return <>{hud && !burst && <ShortcutHud {...hud} />}{burst && <ModeBurst label={burst} onDone={done} />}</>;
}
