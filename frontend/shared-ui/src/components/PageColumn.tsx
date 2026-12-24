import type { ReactNode } from 'react';
import { SectionTabs } from './SectionNav';
import { PAGE_COLUMN, PAGE_INSET } from '../tokens';
import { useChromeLayout } from './AppShell/use-chrome-layout';

export { PAGE_COLUMN, PAGE_INSET };

/**
 * A block on the page column (PAGE_COLUMN, tokens.ts). The header rows, PageShell and SceneTabBar all use
 * it, so the brand, the menu, the page title and a scene's tab bar start on one line. Before (2026-11-30
 * grid review, 1440px): brand at x=39, page title at x=139, a 3D scene's tab row at x=12.
 */

export function PageColumn({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div data-page-column className={`${PAGE_COLUMN} ${className}`}>{children}</div>;
}

/** Height of SceneTabBar. Full-screen scenes subtract it: calc(100dvh - var(--app-header-h) - var(--scene-bar-h)). */
export const SCENE_BAR_H = 56;

/**
 * The one height of a full-screen scene (Map, Planets, Memory views): the viewport minus the sticky header, the
 * scene tab bar and the build footer, so the page never scrolls. It used to leave the footer out and let the page
 * scroll 40 px to reach it; any scroll then slid the scene's top under the sticky header, hiding Brain's search
 * bar (Nat, 2026-12-07). Header and footer publish their real heights (SectionSubnav, BuildFooter).
 */
export const SCENE_HEIGHT = 'h-[calc(100dvh-var(--app-header-h,100px)-var(--scene-bar-h,0px)-var(--app-footer-h,0px))]';

/**
 * The section's page tabs above a full-screen scene (Map, Planets, Map 3D, Graph 3D, Canvas), on the page
 * column instead of floating in the scene's top-left corner. Wrap the scene in an element that sets
 * --scene-bar-h so the scene shrinks by exactly this bar.
 */
export function SceneTabBar({ extra }: { extra?: ReactNode }) {
  const [chrome] = useChromeLayout();   // the sidebar already lists the section's pages: no second row of them
  return (
    <div className="border-b border-border/60 bg-bg-primary" style={{ height: SCENE_BAR_H }} data-page-tabs>
      <PageColumn className="flex h-full items-center gap-3 overflow-x-auto">
        {chrome !== 'sidebar' && <SectionTabs />}
        {extra}
      </PageColumn>
    </div>
  );
}
