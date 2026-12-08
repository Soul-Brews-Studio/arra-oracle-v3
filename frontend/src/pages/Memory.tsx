import { SCENE_HEIGHT } from '@ui-oracle/shared-ui';
import { useSearchParams } from 'react-router-dom';
import { Map } from './Map';
import { Planets } from './Planets';
import { PluginScene } from '../components/PluginScene';
import { pageKind, pluginOptions, useCatalog } from '../plugins/catalog';
import { PluginOff } from '../plugins/PluginGate';
import { PluginBundle } from '../plugins/PluginBundle';
import { pluginView } from '../plugins/views';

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
 * Since 2026-12-07 each view is its own plugin (map, planets, map3d, graph3d, all reading viz-data;
 * docs/design/everything-is-a-plugin.md): a view whose plugin is off shows why instead of its scene,
 * and the 3D views get their settings and any extending plugin's wrapper from the catalog.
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
  const catalog = useCatalog();
  const raw = params.get('view');
  // A view an installed plugin adds (?view=brain from brain-view): its own page chain, its settings, its gate.
  const added = isViewId(raw) ? undefined : pluginView(catalog, raw);
  // Not known until the catalog answers: wait for it rather than build the Map scene and throw it away.
  if (raw && !isViewId(raw) && !catalog) return <div className="px-4 py-12 text-center text-sm text-text-muted">Loading…</div>;
  if (added) {
    if (!added.plugin.enabled) return <div className="mx-auto max-w-2xl px-4 py-12"><PluginOff plugin={added.plugin} /></div>;
    // A DOM or bundle page needs no WebGL renderer: it gets a plain scrolling box (kind comes from plugin.json).
    if (pageKind(added.chain) !== 'scene') {
      return <div className={`${SCENE_HEIGHT} w-full overflow-auto`}><PluginBundle plugin={added.plugin} chain={added.chain} shell={false} /></div>;
    }
    return (
      <div className={`${SCENE_HEIGHT} w-full`}>
        <PluginScene plugin={added.plugin.name} modules={added.modules} options={pluginOptions(added.plugin)} bar={{ title: added.plugin.menu?.[0]?.label ?? added.plugin.name }} />
      </div>
    );
  }
  // No ?view=: the first view whose plugin is on (Map, unless it was turned off).
  const firstOn = VIEWS.find((v) => catalog?.get(v.id)?.enabled !== false)?.id ?? 'map';
  const view: ViewId = isViewId(raw) ? raw : firstOn;
  const plugin = catalog?.get(view);

  // Switching views is a plain link now (section tabs carry ?view=); it drops ?q= as it always did.

  if (plugin && !plugin.enabled) {
    return <div className="mx-auto max-w-2xl px-4 py-12"><PluginOff plugin={plugin} /></div>;
  }
  const chain = plugin?.pageChains.find((c) => c.path === `/map?view=${view}`)?.modules;

  return (
    <div className="relative">
      {/* Memory's pages are the header's tab tray now (2026-12-06): the scene starts right under the header. */}

      {/* Only the active view is mounted — each builds a full Three.js scene, so
          keeping the others alive would burn GPU and memory for nothing. */}
      {view === 'map' && <Map />}
      {view === 'planets' && <Planets />}
      {(view === 'map3d' || view === 'graph3d') && (
        <div className={`${SCENE_HEIGHT} w-full`}>
          <PluginScene plugin={view} modules={chain} options={pluginOptions(plugin)} />
        </div>
      )}
    </div>
  );
}
