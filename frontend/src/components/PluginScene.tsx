import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { setSidebarMode, useT } from '@ui-oracle/shared-ui';
import { apiUrl } from '../api/oracle';
import { createHost, setSubnav, type PluginHost, type SceneTitle } from '../plugins/host';
import { SceneBar } from '../plugins/SceneBar';

/**
 * Full-bleed Three.js host for an ESM visual plugin.
 *
 * This is the same mount contract the Canvas page uses — a module whose default
 * export has `{ name, mount(ctx) }` returning an optional `{ tick, dispose }`, with
 * ctx = { scene, camera, renderer, THREE, options, hooks }. Extracted so the Memory
 * view switcher can host the data-backed plugins (map3d, graph3d) inline.
 *
 * Extend (docs/design/everything-is-a-plugin.md, step 4): `modules` is the page's chain from the
 * plugin catalog, base module first, then one wrapper per plugin that extends it. A wrapper exports
 * `{ name, mount(ctx, next), hooks? }`: it calls `next(ctx)` to let the base draw, adds its own
 * layer, and returns the view (chaining dispose if it added anything). Its `hooks` fill the points
 * the base promises (map3d and graph3d call `ctx.hooks.nodeColor(item)`); a hook gets the earlier
 * one as its last argument and may return undefined to leave the colour to it. `options` are the
 * plugin's settings (Settings, Plugins, or the MCP tool oracle_plugin_set).
 *
 * `el` is the scene's own box (position: relative, the canvas fills it): a module may put its controls, legend and
 * panels in it, and removes them in dispose. `api(path)` turns `/api/...` into the URL of the server this Studio is
 * connected to (?host=), which a module's relative fetch would miss. Added 2026-12-07 for brain-view.
 */
type PluginInstance = { tick?: () => void; dispose?: () => void };
type Hook = (...args: unknown[]) => unknown;
type Ctx = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  THREE: typeof THREE;
  el: HTMLDivElement;
  api: (path: string) => string;
  options: Record<string, unknown>;
  hooks: Record<string, Hook>;
  /** The SDK (src/plugins/host.ts): engine slots, data in, config and navigation back out. Also window.arraHost. */
  host: PluginHost;
};
type PluginModule = {
  default: {
    name: string;
    mount?: (ctx: Ctx, next: (ctx: Ctx) => PluginInstance) => PluginInstance | undefined;
    hooks?: Record<string, Hook>;
  };
};

interface Props {
  /** Plugin basename, e.g. "map3d" or "graph3d" (its module defaults to /plugins/<name>.mjs). */
  plugin: string;
  /** The page's module chain from the catalog: base first, then each extending plugin's wrapper. */
  modules?: Array<{ plugin: string; url: string }>;
  /** The plugin's settings, handed to every module as ctx.options. */
  options?: Record<string, unknown>;
  /** The engine's title row above the scene (plugin views in Memory): its default title, until host.title(). */
  bar?: SceneTitle;
}

/** Built-in modules come from the Studio build; an installed plugin's from the backend (/api/plugins/:name/ui/...). */
const moduleHref = (url: string) => (url.startsWith('/api/') ? apiUrl(url) : url);

/** Chain each module's hooks: a later hook wraps the earlier one (passed as its last argument). */
function chainHooks(mods: PluginModule['default'][]): Record<string, Hook> {
  const hooks: Record<string, Hook> = {};
  for (const mod of mods) {
    for (const [name, hook] of Object.entries(mod.hooks ?? {})) {
      const earlier = hooks[name];
      hooks[name] = (...args) => hook(...args, earlier);
    }
  }
  return hooks;
}

export function PluginScene({ plugin, modules, options, bar }: Props) {
  const t = useT();
  const wrapRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState<SceneTitle | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const urls = (modules?.length ? modules.map((m) => m.url) : [`/plugins/${plugin}.mjs`]).join('\n');
  const optionsKey = JSON.stringify(options ?? {});

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    setLoading(true);
    setError(null);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05050a);
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2000);
    camera.position.z = 3;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const light = new THREE.PointLight(0xffffff, 50, 100);
    light.position.set(3, 3, 5);
    scene.add(light);
    scene.add(new THREE.AmbientLight(0x404060, 1));

    const setSize = () => {
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (w > 0 && h > 0) {
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
    };
    setSize();
    const ro = new ResizeObserver(setSize);
    ro.observe(wrap);

    let instance: PluginInstance = {};
    let raf = 0;
    let disposed = false;

    (async () => {
      try {
        const loaded: PluginModule[] = await Promise.all(urls.split('\n').map((url) => import(/* @vite-ignore */ moduleHref(url))));
        if (disposed) return;
        const [base, ...wrappers] = loaded.map((mod) => mod.default);
        const host = createHost(plugin, { setTitle, controls: controlsRef.current });
        (window as unknown as { arraHost?: PluginHost }).arraHost = host;
        const ctx: Ctx = { scene, camera, renderer, THREE, el: wrap, api: apiUrl, options: JSON.parse(optionsKey), hooks: chainHooks(wrappers), host };
        let mount = (c: Ctx): PluginInstance => base.mount?.(c, () => ({})) ?? {};
        for (const wrapper of wrappers) {
          if (!wrapper.mount) continue;
          const next = mount;
          const own = wrapper.mount;
          mount = (c) => own(c, next) ?? {};
        }
        instance = mount(ctx);
      } catch (err) {
        console.error('plugin load failed:', err);
        if (!disposed) setError(err instanceof Error ? err.message : String(err));
      }
      if (!disposed) setLoading(false);
      const tick = () => {
        if (disposed) return;
        instance.tick?.();
        renderer.render(scene, camera);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    })();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      instance.dispose?.();
      renderer.dispose();
      controlsRef.current?.replaceChildren();   // the plugin's controls leave with it
      setSubnav('shown');                       // a scene that folded the tray gives it back
      setSidebarMode('shown');                  // ... and the sidebar, if it folded that to the rail
      delete (window as unknown as { arraHost?: PluginHost }).arraHost;
    };
  }, [plugin, urls, optionsKey]);

  const box = (
    <div ref={wrapRef} className={bar ? 'w-full min-h-0 flex-1 relative' : 'w-full h-full relative'} style={{ background: '#05050a' }}>
      <canvas ref={canvasRef} className="w-full h-full block" />
      {loading && !error && (
        <div className="absolute inset-0 flex items-center justify-center text-text-muted text-sm pointer-events-none">
          {t('state.loadingPlugin', { name: plugin })}
        </div>
      )}
      {error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center">
          <div className="text-text-primary font-medium">{t('state.loadFailed', { name: plugin })}</div>
          <div className="text-text-muted text-xs font-mono max-w-lg break-words">{error}</div>
        </div>
      )}
    </div>
  );
  if (!bar) return box;
  return (
    <div className="flex h-full w-full flex-col">
      <SceneBar ref={controlsRef} title={title ?? bar} />
      {box}
    </div>
  );
}
