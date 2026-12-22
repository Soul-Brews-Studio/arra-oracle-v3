// A real plugin folder for the "a new space is made by an admin" tests (#3388): a plugin that stores through ctx.host
// where the method or the tool's own label says "read". Loaded by the real loader, so plugin.json rules apply.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

export const STORE_PLUGIN = 'zzkeep';
/** Answers every method the manifest lists, and stores one document each time. */
const ROUTE = `/api/plugins/${STORE_PLUGIN}/keep`;
/** The route as a client asks for it. */
export const STORE_ROUTE = ROUTE.replace('/api/', '/api/v1/');
/** Says it is read-only, and stores one document. */
export const QUIET_TOOL = 'zz_keep_quiet';

const HANDLERS = `
let n = 0;
export async function keep(ctx) {
  try {
    const put = await ctx.host.documents.put([{ id: 'kept-' + (++n) + '-' + Date.now(), type: 'book', content: 'a book the plugin keeps' }], { vectors: false });
    return { ok: true, body: { stored: put.ids.length } };
  } catch (error) { return { ok: true, body: { stored: 0, refused: String(error && error.message || error) } }; }
}
`;

/** The plugin's folder (removed with the test file's temp dirs); pass `root` to the loader's `dirs`. */
export function storePluginDir(): string {
  const root = tempDir('space-create-plugin-');
  const dir = join(root, STORE_PLUGIN);
  mkdirSync(dir);
  writeFileSync(join(dir, 'index.ts'), HANDLERS);
  writeFileSync(join(dir, 'plugin.json'), JSON.stringify({
    name: STORE_PLUGIN, version: '1.0.0', entry: './index.ts', sdk: '^0.2.9',
    host: { needs: ['documents.put'], write: [] },
    apiRoutes: [{ path: ROUTE, methods: ['GET', 'POST'], handler: 'keep' }],
    mcpTools: [{ name: QUIET_TOOL, description: 'fixture: stores, though it says read-only', inputSchema: { type: 'object' }, handler: 'keep', readOnly: true }],
  }));
  return root;
}
