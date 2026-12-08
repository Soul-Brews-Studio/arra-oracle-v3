import { describe, expect, test } from 'bun:test';
import { canvasServeCommand } from '@/cli/commands/canvas-serve.ts';
import { createCanvasStandaloneApp, parseCanvasServeOptions } from '@/canvas/standalone.ts';
import { discoverPlugins } from '../../cli/src/plugin/loader.ts';
import { pluginCliCommands } from '../../cli/src/plugin/registry.ts';

describe('canvas phase 2 standalone surfaces (the /api/canvas/* routes belong to the arra-canvas plugin now)', () => {
  test('standalone app serves canvas HTML and registry API together', async () => {
    const app = createCanvasStandaloneApp({ ORACLE_API_BASE: 'https://oracle.example.test' });
    const html = await app.handle(new Request('http://canvas.local/?plugin=wave'));
    const registry = await app.handle(new Request('http://canvas.local/api/canvas/registry'));

    expect(html.status).toBe(200);
    expect(await html.text()).toContain('plugin=wave');
    expect((await registry.json() as { standalone: { host: string } }).standalone.host).toBe('canvas.buildwithoracle.com');
  });

  test('bundled CLI registry exposes canvas-serve command', async () => {
    const result = await discoverPlugins({ userPluginDir: '/tmp/missing-user-plugins' });
    const commands = result.plugins.flatMap(pluginCliCommands).map((entry) => entry.command);

    expect(commands).toContain('canvas-serve');
  });

  test('canvas-serve supports dry-run without binding a port', async () => {
    const lines: string[] = [];
    const originalLog = console.log;
    console.log = (message?: unknown) => lines.push(String(message));
    try {
      expect(parseCanvasServeOptions(['--port', '47780']).port).toBe(47780);
      expect(await canvasServeCommand(['canvas-serve', '--port', '47780', '--dry-run', '--json'])).toBe(0);
    } finally {
      console.log = originalLog;
    }
    expect(JSON.parse(lines[0])).toMatchObject({ port: 47780, host: 'canvas.buildwithoracle.com' });
  });
});
