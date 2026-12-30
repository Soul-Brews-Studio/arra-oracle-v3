/**
 * The menu rows of a plugin stay in the database when it is switched off (src/plugins/unified-menu-seeder.ts wrote them at start, and a
 * person may have edited them), so a menu read leaves them out: a `plugin` row whose path only switched-off plugins declare. Asked on
 * every read, as the routes ask (src/plugins/plugin-on.ts); the row comes back with the plugin, edits included.
 */
import { readCatalog } from './catalog.ts';

export function switchedOffMenuPaths(): Set<string> {
  const paths = (on: boolean) => readCatalog().filter((plugin) => plugin.enabled === on).flatMap((plugin) => (plugin.menu ?? []).map((entry) => entry.path));
  const off = new Set(paths(false));
  if (off.size) for (const path of paths(true)) off.delete(path);
  return off;
}
