/**
 * Display colours for tiers (Paper D2, 2026-12-09). The server stores each tier's colour for a light page (#3b6fb6,
 * #b8860b ...); on the dark theme those read poorly, so text and counts use the colour mixed toward white, and on the light
 * theme toward black. Fills (dots, the share bar) keep the stored colour. All of it is CSS, so the theme switch needs no
 * re-render: the page sets --tc per tab and tier-colors.css picks the ink for html[data-theme].
 */
export const tcStyle = (color: string): React.CSSProperties => ({ ['--tc' as string]: color });

/** Each tier's share of every note, largest first, only tiers that have notes. */
export function shares(rows: { key: string; label: string; color: string; count: number }[]): { key: string; label: string; color: string; count: number; pct: number }[] {
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  if (!total) return [];
  return rows.filter((r) => r.count > 0).map((r) => ({ ...r, pct: (r.count / total) * 100 })).sort((a, b) => b.count - a.count);
}

export const pctLabel = (pct: number): string => (pct >= 10 ? `${pct.toFixed(0)}%` : pct >= 0.1 ? `${pct.toFixed(1)}%` : '<0.1%');
