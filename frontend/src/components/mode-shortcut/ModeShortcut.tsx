import { useCallback, useEffect, useRef, useState } from 'react';
import { useChromeLayout, useStudioMode, useT } from '@ui-oracle/shared-ui';
import { LAYOUT_SEQUENCE, MODE_SEQUENCE, START, holdsScroll, isTypingTarget, stepSequence } from './sequence';
import { ModeBurst } from './ModeBurst';
import './mode-burst.css';

/**
 * Arrow shortcuts anywhere in Studio (not while typing, not a held key), with the burst: ↑ ↑ ↓ ↓ flips Oracle ↔ Advanced,
 * ← → ← → flips sidebar ↔ header. Mounted once in StudioShell.
 */
export function ModeShortcut() {
  const t = useT();
  const [mode, setMode] = useStudioMode();
  const [layout, setLayout] = useChromeLayout();
  const [burst, setBurst] = useState<string | null>(null);
  const seqMode = useRef(START);
  const seqLayout = useRef(START);
  const now = useRef({ mode, layout });
  now.current = { mode, layout };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || isTypingTarget(e.target)) { seqMode.current = START; seqLayout.current = START; return; }
      const at = performance.now();
      const m = stepSequence(seqMode.current, e.key, at, MODE_SEQUENCE);
      const l = stepSequence(seqLayout.current, e.key, at, LAYOUT_SEQUENCE);
      if (holdsScroll(seqMode.current, m) || holdsScroll(seqLayout.current, l, 1)) e.preventDefault();
      seqMode.current = m.state;
      seqLayout.current = l.state;
      if (m.matched) {
        const next = now.current.mode === 'advanced' ? 'oracle' : 'advanced';
        setMode(next);
        setBurst(next === 'advanced' ? t('settings.mode.advanced') : t('settings.mode.oracle'));
      } else if (l.matched) {
        const next = now.current.layout === 'sidebar' ? 'header' : 'sidebar';
        setLayout(next);
        setBurst(next === 'sidebar' ? t('settings.chrome.sidebar') : t('settings.chrome.header'));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setMode, setLayout, t]);
  const done = useCallback(() => setBurst(null), []);
  return burst ? <ModeBurst label={burst} onDone={done} /> : null;
}
