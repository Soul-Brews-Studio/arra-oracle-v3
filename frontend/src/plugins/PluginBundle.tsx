import { Component, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { EmptyState, PageHeader, PageShell, PageSkeleton, setSidebarMode, useT } from '@ui-oracle/shared-ui';
import { apiUrl } from '../api/oracle';
import { pluginOptions, type CatalogPlugin, type PageChain } from './catalog';
import { createHost, type PluginHost, type SceneTitle } from './host';
import { importPluginModule, pluginAsset } from './plugin-script';

/**
 * A plugin page that is not a Three.js scene (docs/design/plugin-sdk.md, page types A-dom and B). Its module's default
 * export is one of:
 *   { name, Page }            a React component the Studio renders in its own tree (props: PageProps). Router, base
 *                             path and auth context reach it; it draws its own PageShell and PageHeader like any page.
 *   { name, mount(el, ctx) }  draws into a plain box under the page title and returns { dispose }. For DOM modules, or
 *                             React in a root of its own (no router context there: use ctx.host.navigate).
 * A bundle's `css` is linked while the page is mounted. React, react-router-dom and `@arra/ui` are the Studio's own
 * (host-modules.ts), so there is one React in the page. No WebGL renderer is created here.
 */
export interface PageProps { host: PluginHost; options: Record<string, unknown>; params: Record<string, string> }
export type PageCtx = PageProps & { el: HTMLElement; api: (path: string) => string };
type PageModule = { default?: { name?: string; Page?: ComponentType<PageProps>; mount?: (el: HTMLElement, ctx: PageCtx) => { dispose?: () => void } | void } };

/** A page that throws while rendering shows a card instead of taking the Studio down. */
class PageErrors extends Component<{ plugin: string; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error(`plugin page "${this.props.plugin}" failed:`, error); }
  render() { return this.state.error ? <LoadError plugin={this.props.plugin} message={this.state.error.message} /> : this.props.children; }
}

function LoadError({ plugin, message }: { plugin: string; message: string }) {
  const t = useT();
  return (
    <PageShell width="reading">
      <EmptyState title={t('state.loadFailed', { name: plugin })}><p className="font-mono text-xs break-words">{message}</p></EmptyState>
    </PageShell>
  );
}

/** Link the bundle's stylesheet while the page is mounted; it leaves with the page. */
function useStylesheet(plugin: string, css: string | undefined) {
  useEffect(() => {
    if (!css) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    try { link.href = pluginAsset(css); } catch { return; } // the module of the same page says why
    link.dataset.pluginCss = plugin;
    document.head.appendChild(link);
    return () => link.remove();
  }, [plugin, css]);
}

interface Props { plugin: CatalogPlugin; chain: PageChain; params?: Record<string, string>; /** Wrap a mount()-style page in the page column and title (default). */ shell?: boolean }

export function PluginBundle({ plugin, chain, params = {}, shell = true }: Props) {
  const url = chain.modules[chain.modules.length - 1]?.url ?? '';
  const [loaded, setLoaded] = useState<{ url: string; mod?: NonNullable<PageModule['default']>; error?: string } | null>(null);
  const [title, setTitle] = useState<SceneTitle | null>(null);
  const options = useMemo(() => pluginOptions(plugin), [plugin]);
  const host = useMemo(() => createHost(plugin.name, { setTitle, controls: null }), [plugin.name]);
  useStylesheet(plugin.name, chain.css);

  useEffect(() => {
    let live = true;
    importPluginModule<PageModule>(url)
      .then((m) => {
        if (!live) return;
        if (m.default?.Page || m.default?.mount) setLoaded({ url, mod: m.default });
        else setLoaded({ url, error: 'the module has no default export with Page or mount' });
      })
      .catch((err: unknown) => {
        console.error(`plugin page "${plugin.name}" load failed:`, err);
        if (live) setLoaded({ url, error: err instanceof Error ? err.message : String(err) });
      });
    return () => { live = false; };
  }, [url, plugin.name]);

  // window.arraHost for the page's glue code, while it is mounted (as PluginScene does for scenes).
  useEffect(() => {
    (window as unknown as { arraHost?: PluginHost }).arraHost = host;
    return () => { delete (window as unknown as { arraHost?: PluginHost }).arraHost; setSidebarMode('shown'); };   // a page that folded the sidebar gives it back
  }, [host]);

  const mod = loaded?.url === url ? loaded : null;
  if (!mod) return <PageSkeleton />;
  if (mod.error || !mod.mod) return <LoadError plugin={plugin.name} message={mod.error ?? 'empty module'} />;
  const props: PageProps = { host, options, params };
  if (mod.mod.Page) {
    const Page = mod.mod.Page;
    return <PageErrors plugin={plugin.name}><Page {...props} /></PageErrors>;
  }
  const label = title?.title ?? plugin.menu?.[0]?.label ?? plugin.name;
  const box = <MountBox mount={mod.mod.mount!} props={props} plugin={plugin.name} />;
  if (!shell) return box;
  return (
    <PageShell width="wide">
      <PageHeader title={label} subtitle={title?.meta} />
      {box}
    </PageShell>
  );
}

/** The box a mount()-style page draws into; dispose runs when the page, the route or the plugin goes away. */
function MountBox({ mount, props, plugin }: { mount: NonNullable<NonNullable<PageModule['default']>['mount']>; props: PageProps; plugin: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let view: { dispose?: () => void } | void;
    try {
      view = mount(el, { ...props, el, api: apiUrl });
    } catch (err) {
      console.error(`plugin page "${plugin}" mount failed:`, err);
      setError(err instanceof Error ? err.message : String(err));
    }
    return () => {
      try { view?.dispose?.(); } finally { el.replaceChildren(); }
    };
    // props change identity each render; a page is remounted by its route, not by a re-render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mount, plugin]);
  if (error) return <LoadError plugin={plugin} message={error} />;
  return <div ref={ref} data-plugin-page={plugin} className="min-w-0" />;
}
