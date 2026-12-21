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
  // text from --color-danger-ink (index.css): red-300 on dark as before, #b91c1c on light (red-300 on white was 1.9:1)
  btnDanger: 'btn btn-sm border-red-400/30 bg-red-400/10 font-normal text-danger-ink hover:border-red-400/60 hover:bg-red-400/20',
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
  /** THE card (grid review 2026-12-21: five paddings on one card shape). Full border, 16 px on phones, 24 px from md. */
  card: 'min-w-0 rounded-xl border border-border bg-bg-card p-4 md:p-6',
  /** A small tile inside a grid of tiles (stat, model, store): the same card, 16 px at every width. */
  tile: 'min-w-0 rounded-xl border border-border bg-bg-card p-4',
} as const;

/**
 * Zebra rows, daisyUI's `table-zebra` (Paper "Sidebar mode": S1 + S9 light, D1 + D9 dark): every even row takes the
 * next surface tone, so a long row is easy to follow. Put it on the row element itself (`<tr>`, `<li>`, a list item),
 * never on a header row, and keep the 1 px dividers: it paints under them.
 *
 * The tone is the theme's text colour at 4% over whatever is behind the row. In dark that is the drawn row, `#FFFFFF09`
 * on `#0A0A0F` (both come out `#131317`); with the light theme of card #3187 (text `#18181B` on white) it comes out
 * `#F6F6F6`, a touch stronger than its drawn `base-200`. A white tint would vanish on a white page, so this reads
 * `--color-text-primary`, the one colour every theme has to flip. It replaces the row's own fill on even rows, so a row
 * that keeps a card background reads as "every second card one tone up".
 *
 * The three strings below are whole literals on purpose: Tailwind only generates a class it can read in the source,
 * so none of them may be assembled from parts.
 */
export const ZEBRA_ROW = 'even:bg-text-primary/[4%]';

/** Hover for a striped row. A hover below the zebra tone would darken an even row; this stays one step above it. */
export const ZEBRA_ROW_HOVER = 'hover:bg-text-primary/[7%]';

/**
 * The same row when a card inside it paints the surface: Search results are `LogCard`, which fills itself from the
 * legacy `--bg-card` bridge. There the row hands its card the tone instead of painting behind it, where the card's
 * own margin would show the tone as a band. The card's own radius keeps the row's corners.
 */
export const ZEBRA_CARD_ROW = 'even:[--bg-card:color-mix(in_oklab,var(--color-text-primary)_4%,transparent)]';
