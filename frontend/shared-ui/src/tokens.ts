// Design tokens shared across studio + vector + canvas.
// Keep this file small — only tokens that multiple apps consume.

/**
 * THE page column: every left edge (header rows, page titles, tab rows, scene tab bars) sits on it.
 * Max 1200px with 20px / 24px side gutters (phone / desktop), so content spans min(1152, W - 48), centred.
 * This is the only place the width and the gutters are written; everything else imports PAGE_COLUMN.
 * Spacing was fixed five times (11-25..11-30) because this number lived in seven files. Checked by
 * scripts/check-spacing.mjs.
 */
export const PAGE_COLUMN = 'mx-auto w-full min-w-0 max-w-[1200px] px-5 md:px-6';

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
