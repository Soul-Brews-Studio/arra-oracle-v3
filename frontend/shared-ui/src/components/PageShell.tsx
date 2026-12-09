import type { ReactNode } from 'react';
import { LAYOUT, PAGE_COLUMN, type PageWidth } from '../tokens';

interface PageShellProps {
  children: ReactNode;
  /**
   * Page width: `reading` 900px (lists, feeds, docs), `wide` the whole column (tables,
   * dashboards, Hub), `form` 640px (settings, single forms), `full` no cap
   * (canvas / 3D scenes). Default `reading`.
   */
  width?: PageWidth;
  /** Legacy escape hatch: an exact max-width. Prefer `width`. */
  maxWidth?: string;
  /** Extra class names to merge onto the container. */
  className?: string;
}

/**
 * The one page container. Every top-level route uses it (directly or through a layout that does), so every
 * page starts at the same distance under the header (24px phone / 32px desktop) on the page column
 * (PAGE_COLUMN, tokens.ts). `width` only caps how far content runs to the right inside the column; the left
 * edge never moves. `full` (scenes) takes the whole row.
 */
export function PageShell({ children, width = 'reading', maxWidth, className = '' }: PageShellProps) {
  const cap = maxWidth ?? LAYOUT.widths[width];
  const box = width === 'full' && !maxWidth ? 'w-full min-w-0' : PAGE_COLUMN;
  return (
    <div data-page-column={box === PAGE_COLUMN || undefined} className={`${box} py-6 md:py-8 ${className}`}>
      <div className="min-w-0" style={cap === 'none' ? undefined : { maxWidth: cap }}>
        {children}
      </div>
    </div>
  );
}
