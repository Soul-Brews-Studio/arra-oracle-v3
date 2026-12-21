// ⌘K actions beside the pages: flip Oracle ↔ Advanced and sidebar ↔ header (the same as ↑ ↑ ↓ ↓ and ← → ← →). A row whose
// path starts with "#" is an action, not a page; runAction says what it does.
import type { PageMatch } from './menuMatch';

export type PaletteAction = '#mode' | '#layout';

export function paletteActions(query: string, mode: 'oracle' | 'advanced', layout: 'sidebar' | 'header', t: (k: string) => string): PageMatch[] {
  const section = t('palette.actions');
  const rows: PageMatch[] = [
    { section, label: `${mode === 'advanced' ? t('palette.toOracle') : t('palette.toAdvanced')}  (↑ ↑ ↓ ↓)`, path: '#mode' },
    { section, label: `${layout === 'sidebar' ? t('palette.toHeader') : t('palette.toSidebar')}  (← → ← →)`, path: '#layout' },
  ];
  const q = query.trim().toLowerCase();
  return q ? rows.filter((r) => r.label.toLowerCase().includes(q) || r.section.toLowerCase().includes(q)) : rows;
}

export const isAction = (path: string): path is PaletteAction => path === '#mode' || path === '#layout';
