import { useEffect } from 'react';

const SPARKS = 28;
const COLORS = ['#f59e0b', '#ef4444', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#facc15'];

/**
 * The burst shown when ↑ ↑ ↓ ↓ flips the mode: a flash, a ring and sparks flying out from the centre, then the new mode's name.
 * Pure CSS keyframes (mode-burst.css); gone after ~1.1 s. Nothing moves for people who ask for reduced motion: only the label shows.
 */
export function ModeBurst({ label, onDone }: { label: string; onDone: () => void }) {
  useEffect(() => { const id = setTimeout(onDone, 1200); return () => clearTimeout(id); }, [onDone]);
  return (
    <div className="mode-burst pointer-events-none fixed inset-0 z-[200] flex items-center justify-center" role="status" aria-live="polite" data-mode-burst>
      <div className="mode-burst-flash" />
      <div className="mode-burst-ring" />
      {Array.from({ length: SPARKS }, (_, i) => (
        <span key={i} className="mode-burst-spark"
          style={{ '--a': `${(360 / SPARKS) * i}deg`, '--d': `${140 + (i % 4) * 45}px`, background: COLORS[i % COLORS.length] } as React.CSSProperties} />
      ))}
      <div className="mode-burst-label rounded-xl border border-border bg-bg-card px-5 py-3 text-xl font-bold text-text-primary shadow-2xl">{label}</div>
    </div>
  );
}
