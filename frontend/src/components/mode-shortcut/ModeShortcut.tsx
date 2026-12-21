import { useCallback, useEffect, useRef, useState } from 'react';
import { useStudioMode, useT } from '@ui-oracle/shared-ui';
import { START, isTypingTarget, stepSequence } from './sequence';
import { ModeBurst } from './ModeBurst';
import './mode-burst.css';

/** Listens for ↑ ↑ ↓ ↓ anywhere in Studio (not while typing), plays the burst and flips Oracle ↔ Advanced. Mounted once in StudioShell. */
export function ModeShortcut() {
  const t = useT();
  const [mode, setMode] = useStudioMode();
  const [burst, setBurst] = useState<string | null>(null);
  const seq = useRef(START);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || isTypingTarget(e.target)) { seq.current = START; return; }
      const step = stepSequence(seq.current, e.key, performance.now());
      seq.current = step.state;
      if (!step.matched) return;
      const next = modeRef.current === 'advanced' ? 'oracle' : 'advanced';
      setMode(next);
      setBurst(next === 'advanced' ? t('settings.mode.advanced') : t('settings.mode.oracle'));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setMode, t]);
  const done = useCallback(() => setBurst(null), []);
  return burst ? <ModeBurst label={burst} onDone={done} /> : null;
}
