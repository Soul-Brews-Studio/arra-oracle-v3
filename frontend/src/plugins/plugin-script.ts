/**
 * The one place that loads a plugin page's script (and the address of its stylesheet). A catalog says where a module is as a
 * path: `/api/...` on the server Studio talks to, `/plugins/...` in Studio's own build. An address with a server in it is
 * refused, and so is a server whose script may not run in Studio (shared-ui mayRunScriptFrom).
 * tests/build/plugin-script-one-door.test.ts finds an import of an address anywhere else.
 */
import { apiUrl, mayRunScriptFrom } from '@ui-oracle/shared-ui';

export function pluginAsset(path: string): string {
  const kind = /^\/(api|plugins)\//.exec(path)?.[1];
  const base = kind === 'api' ? new URL(apiUrl('/')).origin : window.location.origin;
  const url = kind ? new URL(path, base) : null;
  if (!url || url.origin !== base || !url.pathname.startsWith(`/${kind}/`)) throw new Error(`not a path of a plugin page: ${path}`);
  if (!mayRunScriptFrom(base)) throw new Error(`this Studio does not run plugin pages of ${base}. The server that serves this Studio can allow it: ARRA_PLUGIN_SCRIPT_ORIGINS=${base}`);
  return url.href;
}

export const importPluginModule = async <T>(path: string): Promise<T> => await import(/* @vite-ignore */ pluginAsset(path)) as T;
