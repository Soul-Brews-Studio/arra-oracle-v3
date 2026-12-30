import type { CSSProperties, ReactNode } from 'react';

interface DetailGridProps {
  /** The primary content (an article, a form). Takes the free width. */
  main: ReactNode;
  /** Optional side card. Null or undefined gives one full-width column. */
  aside?: ReactNode;
  /** Aside column width in px from the `lg` breakpoint. Default 380. */
  asideWidth?: number;
  /** Sticky offset in px for the aside from `lg`. Default 16. */
  stickyTop?: number;
}

/**
 * Detail page layout: main + sticky aside. One column below `lg`; from `lg` a CSS grid
 * `minmax(0,1fr) | asideWidth`. The width travels in a CSS variable so one static Tailwind
 * class serves every width. Without an aside there is one column, no empty right track.
 */
export function DetailGrid({ main, aside, asideWidth = 380, stickyTop = 16 }: DetailGridProps) {
  const has = aside != null && aside !== false;
  const style = { '--detail-aside': `${asideWidth}px` } as CSSProperties;
  const asideStyle = { '--detail-sticky': `${stickyTop}px` } as CSSProperties;
  return (
    <div
      data-detail-grid
      style={has ? style : undefined}
      className={`grid grid-cols-1 gap-8 ${has ? 'lg:grid-cols-[minmax(0,1fr)_var(--detail-aside)]' : ''}`}
    >
      <div className="min-w-0">{main}</div>
      {has && (
        <aside data-detail-aside style={asideStyle} className="min-w-0 lg:sticky lg:top-[var(--detail-sticky)] lg:self-start">
          {aside}
        </aside>
      )}
    </div>
  );
}
