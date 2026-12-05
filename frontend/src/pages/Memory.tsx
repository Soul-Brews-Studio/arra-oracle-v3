import { SceneTabBar, SCENE_BAR_H } from '@ui-oracle/shared-ui';
import { useSearchParams } from 'react-router-dom';
import { Map } from './Map';
import { Planets } from './Planets';
import { PluginScene } from '../components/PluginScene';

/**
 * Memory — one home for every view of the document universe.
 *
 * These visualisations all render the same corpus, but historically lived in
 * two places: Map/Planets under studio, and map3d/graph3d as Canvas plugins.
 * That split mirrored the old pre-monorepo repo boundaries, not anything a
 * user cares about, so the data-backed views are gathered here behind one
 * switcher. Canvas stays what it actually is — a sandbox for plugins that draw
 * procedural scenes rather than your knowledge.
 *
 * The active view lives in `?view=` so a particular view is linkable/shareable.
 */
const VIEWS = [
  { id: 'map', label: 'Map', hint: 'Globes per project — the default knowledge map' },
  { id: 'planets', label: 'Planets', hint: 'Orbital view: documents orbit their project star' },
  { id: 'map3d', label: 'Map 3D', hint: 'Raw 3D point map (plugin)' },
  { id: 'graph3d', label: 'Graph 3D', hint: 'Force-directed concept graph (plugin)' },
] as const;

type ViewId = typeof VIEWS[number]['id'];

function isViewId(v: string | null): v is ViewId {
  return v != null && VIEWS.some(x => x.id === v);
}

export function Memory() {
  const [params] = useSearchParams();
  const raw = params.get('view');
  const view: ViewId = isViewId(raw) ? raw : 'map';

  // Switching views is a plain link now (section tabs carry ?view=); it drops ?q= as it always did.

  return (
    <div className="relative" style={{ ['--scene-bar-h' as string]: `${SCENE_BAR_H}px` }}>
      {/* Memory's pages as the section tab row, on the page column above the scene (it floated at the
          scene's top-left corner, 12px from the edge, off every other page's left edge: grid review 2026-11-30). */}
      <SceneTabBar />

      {/* Only the active view is mounted — each builds a full Three.js scene, so
          keeping the others alive would burn GPU and memory for nothing. */}
      {view === 'map' && <Map />}
      {view === 'planets' && <Planets />}
      {(view === 'map3d' || view === 'graph3d') && (
        <div className="h-[calc(100dvh-var(--app-header-h,100px)-var(--scene-bar-h,0px))] w-full">
          <PluginScene plugin={view} />
        </div>
      )}
    </div>
  );
}
