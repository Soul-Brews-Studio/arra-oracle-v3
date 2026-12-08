/** A plugin directory with `server` + `embedder` (docs/design/embedder-contract.md) in a temp plugin root, and a temp data dir. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { syncPluginEmbedders, type PluginEmbedder } from '@/plugins/embedder-registration.ts';

export const BASE_URL = 'http://127.0.0.1:47778';

export function writePlugin(root: string, name: string, extra: Record<string, unknown> = {}): string {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'serve.ts'), '// the server is never started in these tests\n');
  writeFileSync(join(dir, 'plugin.json'), JSON.stringify({
    name, version: '1.0.0', entry: 'serve.ts',
    server: { command: 'bun', args: ['serve.ts'], healthPath: '/health', autostart: false },
    embedder: { contract: 1, models: [{ name: 'fx-model', dimensions: 4 }] },
    ...extra,
  }));
  return dir;
}

/** A temp plugin root and data dir (ORACLE_DATA_DIR points at the data dir until `restore`). */
export function sandbox(prefix = 'embedder-plugin-', baseUrl = BASE_URL) {
  const root = mkdtempSync(join(tmpdir(), `${prefix}root-`));
  const dataDir = mkdtempSync(join(tmpdir(), `${prefix}data-`));
  const saved = process.env.ORACLE_DATA_DIR;
  process.env.ORACLE_DATA_DIR = dataDir;
  const warnings: string[] = [];
  const onEmbedders = (embedders: PluginEmbedder[]) => { syncPluginEmbedders(embedders, { baseUrl, warn: (m) => warnings.push(m) }); };
  return {
    root, dataDir, warnings,
    /** Load the plugin root the way the server does (loader + init), registering embedder plugins. */
    load: async () => { const runtime = await loadUnifiedPlugins({ dirs: [root], warn: (m) => warnings.push(m), onEmbedders }); await runtime.init(); return runtime; },
    restore: () => {
      if (saved === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved;
      rmSync(root, { recursive: true, force: true }); rmSync(dataDir, { recursive: true, force: true });
    },
  };
}
