import { forwardRef, useState } from 'react';
import { SCENE_BAR_H, useT } from '@ui-oracle/shared-ui';
import { setSubnav, type SceneTitle } from './host';

/**
 * The engine-owned title row above a plugin scene (Nat 2026-12-07: "cut a slot under the submenu for their title,
 * and hold it there"). Left: the title slot on the page column, so every plugin's title starts where the menu does.
 * Right: the controls slot, flush to the canvas edge (24 px), which the plugin fills through ctx.host.controls.
 * A plugin that never calls host.title() still gets its catalog label here.
 */
export const SceneBar = forwardRef<HTMLDivElement, { title: SceneTitle }>(function SceneBar({ title }, controlsRef) {
  const t = useT();
  // Fold the header's page-tab row (Nat: "three levels of menu is confusing, one must hide"): the scene then sits
  // two rows under the top. A plugin may fold it too (host.chrome.subnav); leaving the scene unfolds it.
  const [folded, setFolded] = useState(() => document.documentElement.dataset.subnav === 'collapsed');
  const fold = () => { setSubnav(folded ? 'shown' : 'collapsed'); setFolded(!folded); };
  return (
    <div className="flex w-full min-w-0 max-w-full items-center overflow-hidden border-b border-border/60 bg-black" style={{ height: SCENE_BAR_H }} data-scene-bar>
      {/* the page column's left edge (PAGE_COLUMN: max 1200 incl. 24 px gutters), as a padding on the full-width row */}
      <div className="flex min-w-0 shrink items-baseline gap-2.5" style={{ paddingLeft: 'max(24px, calc((100% - 1200px) / 2 + 24px))' }} data-scene-title>
        {title.icon && <span className="inline-flex h-4 w-4 shrink-0 self-center text-text-primary [&_svg]:h-4 [&_svg]:w-4" dangerouslySetInnerHTML={{ __html: title.icon }} />}
        <span className="shrink-0 text-[15px] font-semibold text-text-primary">{title.title}</span>
        {title.meta && <span className="truncate text-xs text-text-muted">{title.meta}</span>}
      </div>
      {/* a plugin's controls scroll inside the bar on a narrow screen instead of widening the page (grid review 2026-12-21: /map scrolled sideways at 390 and 768) */}
      <div ref={controlsRef} className="ml-auto flex min-w-0 shrink items-center gap-2.5 overflow-x-auto" data-scene-controls />
      <button type="button" onClick={fold} aria-pressed={folded} title={folded ? t('scene.showTabs') : t('scene.hideTabs')}
        className="btn btn-sm btn-ghost btn-square mx-3 mr-5 shrink-0 text-text-secondary hover:text-text-primary" data-subnav-toggle>
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {folded ? <path d="m6 9 6 6 6-6" /> : <path d="m18 15-6-6-6 6" />}
        </svg>
      </button>
    </div>
  );
});
