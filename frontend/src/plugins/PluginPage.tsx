import { Link, useLocation } from 'react-router-dom';
import { EmptyState, PageShell, PageSkeleton, SCENE_HEIGHT, useBase, useT } from '@ui-oracle/shared-ui';
import { PluginScene } from '../components/PluginScene';
import { pageKind, pluginOptions, useCatalog } from './catalog';
import { resolvePluginPage } from './pageMatch';
import { PluginBundle } from './PluginBundle';
import { PluginGate } from './PluginGate';

/**
 * The route for a page a plugin declares at a path of its own (`pages[].path` in plugin.json): App.tsx mounts it as
 * the `*` fallback, after every page the Studio names. The catalog says which plugin owns the URL and how to draw it
 * (kind): a prebuilt bundle or DOM module (PluginBundle, no WebGL) or a Three.js scene (PluginScene). It sits behind
 * the plugin's gate, so turning the plugin off closes the page; a path no plugin has shows where to find one.
 */
export function PluginPage() {
  const t = useT();
  const catalog = useCatalog();
  const base = useBase();
  const { pathname } = useLocation();
  const found = resolvePluginPage(catalog, base && pathname.startsWith(base) ? pathname.slice(base.length) || '/' : pathname);
  if (found.state === 'loading') return <PageSkeleton />;
  if (found.state === 'missing') {
    return (
      <PageShell width="reading">
        <EmptyState title={t('state.noPage')}>
          <p>{t('state.noPageAt')} <code>{found.pathname}</code></p>
          <p className="mt-3">
            <Link to="/plugins?tab=available" className="text-accent underline-offset-2 hover:underline">{t('state.findPlugin')}</Link>
          </p>
        </EmptyState>
      </PageShell>
    );
  }
  const { plugin, chain, params } = found;
  return (
    <PluginGate name={plugin.name}>
      {pageKind(chain) === 'scene' ? (
        <div className={`${SCENE_HEIGHT} w-full`}>
          <PluginScene plugin={plugin.name} modules={chain.modules} options={pluginOptions(plugin)} bar={{ title: plugin.menu?.[0]?.label ?? plugin.name }} />
        </div>
      ) : (
        <PluginBundle key={`${plugin.name}${chain.path}`} plugin={plugin} chain={chain} params={params} />
      )}
    </PluginGate>
  );
}
