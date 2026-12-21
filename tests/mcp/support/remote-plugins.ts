// A real plugin folder for the remote-MCP tests (#3157): loaded by the real loader, so plugin.json rules apply.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadUnifiedPlugins, type UnifiedLoaderOptions } from '@/plugins/unified-loader.ts';

export type FixtureTool = Record<string, unknown> & { name: string };

const HANDLERS = `
export function hello(ctx) { return { body: { hello: ctx.args[0]?.who ?? 'nobody' } }; }
export async function slow() { await new Promise((resolve) => setTimeout(resolve, 300)); return { body: { done: true } }; }
`;

/** `manifest`: more plugin.json fields (`enabled: false`, `depends`). */
export function pluginFixture(plugin: string, tools: FixtureTool[], manifest: Record<string, unknown> = {}) {
  const root = mkdtempSync(join(tmpdir(), 'arra-remote-mcp-'));
  const dir = join(root, plugin);
  mkdirSync(dir);
  writeFileSync(join(dir, 'index.ts'), HANDLERS);
  writeFileSync(join(dir, 'plugin.json'), JSON.stringify({
    name: plugin, version: '1.0.0', entry: './index.ts', ...manifest,
    mcpTools: tools.map((tool) => ({ description: `fixture ${tool.name}`, inputSchema: { type: 'object' }, handler: 'hello', ...tool })),
  }));
  return {
    root,
    load: (options: UnifiedLoaderOptions = {}) => loadUnifiedPlugins({ dirs: [root], ...options }),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}
