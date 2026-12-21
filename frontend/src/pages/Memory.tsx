import { EmptyState, SCENE_HEIGHT, useAllSections, useT } from '@ui-oracle/shared-ui';
import { Link, useSearchParams } from 'react-router-dom';
import { PluginScene } from '../components/PluginScene';
import { pageKind, pluginOptions, useCatalog, type CatalogPlugin } from '../plugins/catalog';
import { PluginOff } from '../plugins/PluginGate';
import { PluginBundle } from '../plugins/PluginBundle';
import { firstView, pluginView, viewOff, viewTitle } from '../plugins/views';

/**
 * Memory — one home for every view of the document universe, at `/map?view=<id>`.
 *
 * The shell is core's; the views are plugins. `views` brings Map, Planets, Map 3D and Graph 3D (all reading the data
 * API that stays in core, viz-data), time-travel brings Time, brain-view brings Brain: whichever plugin has a page on
 * `/map?view=<id>` answers it (plugins/views.ts). A view whose plugin, or whose own switch in the plugin's settings,
 * is off shows why instead of its scene; a scene gets the plugin's settings and any extending plugin's wrapper.
 * Canvas stays what it actually is: a sandbox for plugins that draw procedural scenes rather than your knowledge.
 *
 * The active view lives in `?view=` so a particular view is linkable/shareable. With none (`/map`), the first view
 * that is on opens (plugins/views.ts firstView); with no view installed, a card says where to get one.
 */
export function Memory() {
  const t = useT();
  const [params] = useSearchParams();
  const catalog = useCatalog();
  const tabs = useAllSections().find((s) => s.key === 'memory')?.tabs.map((tab) => tab.path) ?? [];
  // Not known until the catalog answers: wait for it rather than guess a view.
  if (!catalog) return <div className="px-4 py-12 text-center text-sm text-text-muted">{t('common.loading')}</div>;

  const id = params.get('view') ?? firstView(catalog, tabs);
  const found = pluginView(catalog, id ?? null);
  if (!found) return <NoView id={params.get('view')} />;
  const { plugin, chain, modules } = found;
  if (!plugin.enabled) return <div className="mx-auto max-w-2xl px-4 py-12"><PluginOff plugin={plugin} /></div>;
  if (viewOff(plugin, id!)) return <ViewOff plugin={plugin} id={id!} />;
  // A DOM or bundle page needs no WebGL renderer: it gets a plain scrolling box (kind comes from plugin.json).
  if (pageKind(chain) !== 'scene') {
    return <div className={`${SCENE_HEIGHT} w-full overflow-auto`}><PluginBundle plugin={plugin} chain={chain} shell={false} /></div>;
  }
  // Only the active view is mounted: each builds a full Three.js scene, keeping the others alive would burn GPU for nothing.
  return (
    <div className={`${SCENE_HEIGHT} w-full`}>
      <PluginScene plugin={plugin.name} modules={modules} options={pluginOptions(plugin)} bar={{ title: viewTitle(plugin, id!) }} />
    </div>
  );
}

/** The plugin is on but the view's own switch (`<id>Enabled`) is off: one plugin, several views. */
function ViewOff({ plugin, id }: { plugin: CatalogPlugin; id: string }) {
  const t = useT();
  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <EmptyState title={t('state.viewOff', { view: viewTitle(plugin, id) })}>
        <p>{t('state.viewOffHint', { name: plugin.name })}</p>
        <p className="mt-3">
          <Link to={`/plugins/${plugin.name}`} className="text-accent underline-offset-2 hover:underline">{t('state.viewOpenSettings', { name: plugin.name })}</Link>
        </p>
      </EmptyState>
    </div>
  );
}

/** No installed plugin has a page on this view: say so, and say where views come from. */
function NoView({ id }: { id: string | null }) {
  const t = useT();
  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <EmptyState title={id ? t('state.noViewNamed', { id }) : t('state.noView')}>
        <p>{t('state.noViewBody')}</p>
        <p className="mt-3">
          <Link to="/plugins?tab=available" className="text-accent underline-offset-2 hover:underline">{t('state.noViewFind')}</Link>
        </p>
      </EmptyState>
    </div>
  );
}
