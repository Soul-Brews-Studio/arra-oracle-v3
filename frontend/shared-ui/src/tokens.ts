// Design tokens shared across studio + vector + canvas.
// Keep this file small — only tokens that multiple apps consume.

/**
 * THE page column: every left edge (header rows, page titles, tab rows, scene tab bars) sits on it.
 * Max 1200px with 20px / 24px side gutters (phone / desktop), so content spans min(1152, W - 48), centred
 * (or flush left after the sidebar: --page-align below).
 * This is the only place the width and the gutters are written; everything else imports PAGE_COLUMN.
 * Spacing was fixed five times (11-25..11-30) because this number lived in seven files. Checked by
 * scripts/check-spacing.mjs.
 */
export const PAGE_COLUMN = 'ms-[var(--page-align,auto)] me-auto w-full min-w-0 max-w-[1200px] px-5 md:px-[var(--page-gutter,1.5rem)]';

/**
 * The two knobs of the column, as CSS variables a layout sets on an ancestor (grid review 2026-12-21: the sidebar
 * layout overrode the column's own margin and padding from CSS, so its gutter was 32 px while the token said 24).
 * --page-gutter: the desktop side gutter (unset = 1.5rem / 24 px; phones keep 20 px).
 * --page-align:  where the column starts (unset = centred; the sidebar layout sets 0px: flush after the sidebar).
 * PAGE_INSET is the same left edge as a padding on a full-width row (SceneBar's title), so a row that cannot be a
 * column still starts where page titles start, in both layouts.
 */
export const PAGE_INSET =
  'ps-[calc(var(--page-align,max(0px,(100%_-_1200px)/2))_+_1.25rem)] md:ps-[calc(var(--page-align,max(0px,(100%_-_1200px)/2))_+_var(--page-gutter,1.5rem))]';

export const LAYOUT = {
  /**
   * Content caps INSIDE the column (PageShell `width`); they never move the left edge.
   * `wide` = the whole column, `full` = no column at all (full-screen scenes).
   */
  widths: { reading: '900px', wide: 'none', form: '640px', full: 'none' },
} as const;

export type PageWidth = keyof typeof LAYOUT.widths;

export const CHIP_COLORS = {
  checking: {
    bg: 'rgba(148, 163, 184, 0.12)',
    border: 'rgba(148, 163, 184, 0.3)',
    dot: '#94a3b8',
  },
  live: {
    bg: 'rgba(74, 222, 128, 0.12)',
    border: 'rgba(74, 222, 128, 0.4)',
    dot: '#4ade80',
  },
  demo: {
    bg: 'rgba(251, 191, 36, 0.12)',
    border: 'rgba(251, 191, 36, 0.4)',
    dot: '#fbbf24',
  },
} as const;
