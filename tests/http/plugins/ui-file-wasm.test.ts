/**
 * The WASM slot (docs/design/plugin-sdk.md): a plugin may ship a WebAssembly app beside its page module — the
 * wasm-bindgen glue (.js), the .wasm and its assets — named in ui[]. A .wasm comes back as application/wasm, or
 * WebAssembly.instantiateStreaming refuses it.
 */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { configureInstalledPlugins } from '../../../src/catalog/installed.ts';
import { PLUGIN_STATE_SETTING } from '../../../src/catalog/state.ts';
import { setSetting } from '../../../src/db/index.ts';
import uiFile from '../../../src/routes/plugins/ui-file.ts';
import { pluginDir } from '../../plugins/_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-ui-wasm-'));
const dir = pluginDir(tmp, 'game', {
  description: 'a WASM scene', tier: 'extra',
  pages: [{ path: '/map?view=game', mjs: 'game.mjs' }],
  ui: ['game_glue.js', 'game_bg.wasm', 'sprites.png', 'notes.txt'],
});
writeFileSync(join(dir, 'game.mjs'), 'export default { name: "game", mount: () => ({}) };\n');
writeFileSync(join(dir, 'game_glue.js'), 'export default async function init() {}\n');
writeFileSync(join(dir, 'game_bg.wasm'), new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]));
writeFileSync(join(dir, 'sprites.png'), new Uint8Array([0x89, 0x50, 0x4e, 0x47]));

const app = new Elysia().use(uiFile);
const get = (path: string) => app.handle(new Request(`http://arra.local${path}`));
beforeEach(() => { setSetting(PLUGIN_STATE_SETTING, null); configureInstalledPlugins([tmp]); });
afterAll(() => { setSetting(PLUGIN_STATE_SETTING, null); configureInstalledPlugins([]); rmSync(tmp, { recursive: true }); });

test('the .wasm is served as application/wasm, byte for byte', async () => {
  const res = await get('/api/plugins/game/ui/game_bg.wasm');
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toBe('application/wasm');
  expect([...new Uint8Array(await res.arrayBuffer())].slice(0, 4)).toEqual([0x00, 0x61, 0x73, 0x6d]);
});

test('the glue is a module and the sprite an image', async () => {
  expect((await get('/api/plugins/game/ui/game_glue.js')).headers.get('content-type')).toBe('text/javascript; charset=utf-8');
  expect((await get('/api/plugins/game/ui/sprites.png')).headers.get('content-type')).toBe('image/png');
});

test('other file types are still refused, even when ui[] names them', async () => {
  expect((await get('/api/plugins/game/ui/notes.txt')).status).toBe(400);
});
