const GLYPH: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };

/**
 * Shows how far a shortcut has got (Nat 2026-12-21: "งงมากว่าต้องกดยังไง"): its four keys, the ones pressed lit, and what it will do.
 * Appears once two keys of a sequence are in, so a plain ↑ ↓ to scroll never shows it.
 */
export function ShortcutHud({ keys, at, target }: { keys: readonly string[]; at: number; target: string }) {
  return (
    <div className="pointer-events-none fixed bottom-6 left-1/2 z-[190] -translate-x-1/2" role="status" aria-live="polite" data-shortcut-hud>
      <div className="flex items-center gap-2 rounded-full border border-border bg-bg-card/95 px-4 py-2 font-sans text-sm text-text-secondary shadow-2xl">
        {keys.map((k, i) => (
          <kbd key={i} className={`inline-flex h-7 w-7 items-center justify-center rounded-md border text-base ${i < at ? 'border-accent bg-accent/20 text-accent' : 'border-border text-text-muted'}`}>{GLYPH[k] ?? k}</kbd>
        ))}
        <span className="ml-1 whitespace-nowrap">→ {target}</span>
      </div>
    </div>
  );
}
