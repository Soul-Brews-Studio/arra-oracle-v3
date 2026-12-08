/**
 * Studio's control classes on daisyUI 5 (src/daisy.css, theme "arra" on Studio's own colours). One height per size
 * from one unit (0.25rem): sm = 32 px buttons/inputs/selects, xs = 24 px, badge-sm = 20 px, toggle-sm = 20 px.
 * Use these instead of per-page padding: a page's own `px-3 py-1.5` is how buttons drifted to 26-43 px (grid review
 * 2026-12-07). Colour stays Studio's: the variants below only set border/background/text with Studio tokens.
 */
export const UI = {
  /** Default action: outlined, quiet. */
  btn: 'btn btn-sm border-border bg-transparent font-normal text-text-secondary hover:border-border-hover hover:bg-white/[0.04] hover:text-text-primary',
  /** The one main action of a form or page. */
  btnPrimary: 'btn btn-sm btn-primary font-medium',
  /** Destructive. */
  btnDanger: 'btn btn-sm border-red-400/30 bg-red-400/10 font-normal text-red-300 hover:border-red-400/60 hover:bg-red-400/20',
  /** Text-only, for icon buttons and inline actions. */
  btnGhost: 'btn btn-sm btn-ghost font-normal text-text-secondary hover:text-text-primary',
  /** Compact (24 px), for buttons inside rows and cards. */
  btnXs: 'btn btn-xs border-border bg-transparent font-normal text-text-secondary hover:border-border-hover hover:text-text-primary',
  input: 'input input-sm w-full border-border bg-bg-card text-text-primary placeholder:text-text-muted focus-within:border-accent focus:border-accent focus:outline-none',
  select: 'select select-sm border-border bg-bg-card text-text-primary focus:border-accent focus:outline-none',
  textarea: 'textarea textarea-sm w-full border-border bg-bg-card text-text-primary placeholder:text-text-muted focus:border-accent focus:outline-none',
  badge: 'badge badge-sm border-border bg-white/[0.04] font-normal text-text-secondary',
  toggle: 'toggle toggle-sm toggle-primary',
  checkbox: 'checkbox checkbox-sm checkbox-primary',
} as const;
