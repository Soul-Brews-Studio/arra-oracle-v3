import type { ReactNode } from 'react';
import { SectionTabs } from './SectionNav';
import { PAGE_COLUMN } from '../tokens';

export { PAGE_COLUMN };

/**
 * A block on the page column (PAGE_COLUMN, tokens.ts). The header rows, PageShell and SceneTabBar all use
 * it, so the brand, the menu, the page title and a scene's tab bar start on one line. Before (2026-11-30
 * grid review, 1440px): brand at x=39, page title at x=139, a 3D scene's tab row at x=12.
 */

export function PageColumn({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`${PAGE_COLUMN} ${className}`}>{children}</div>;
}

/** Height of SceneTabBar. Full-screen scenes subtract it: calc(100dvh - var(--app-header-h) - var(--scene-bar-h)). */
export const SCENE_BAR_H = 56;

/**
 * The section's page tabs above a full-screen scene (Map, Planets, Map 3D, Graph 3D, Canvas), on the page
 * column instead of floating in the scene's top-left corner. Wrap the scene in an element that sets
 * --scene-bar-h so the scene shrinks by exactly this bar.
 */
export function SceneTabBar({ extra }: { extra?: ReactNode }) {
  return (
    <div className="border-b border-border/60 bg-bg-primary" style={{ height: SCENE_BAR_H }} data-page-tabs>
      <PageColumn className="flex h-full items-center gap-3 overflow-x-auto">
        <SectionTabs />
        {extra}
      </PageColumn>
    </div>
  );
}
