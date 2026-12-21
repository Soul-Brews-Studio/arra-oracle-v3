/**
 * #3160: on the sidecar, PUT /api/vector/config/:collection checks `adapter` against the engine registry
 * (config-api-utils.ts normalizedUpdate -> engine-known.ts unknownVectorEngineProblem). A plugin engine the sidecar loaded at boot
 * passes that check; with no plugin it is a 400. Collection `x` does not exist, so a passed check answers 404 and writes nothing.
 */
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pluginDir } from '@tests/plugins/_fixtures.ts';
import { runSidecarProbe, sidecarEntry } from '@tests/unit/vector/_sidecar-child.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-sidecar-adapter-'));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const probe = `const m = await import(${JSON.stringify(sidecarEntry)});
const res = await m.createVectorServerApp().handle(new Request('http://localhost/api/vector/config/x',
  { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ adapter: 'e-live' }) }));
console.log('PROBE ' + JSON.stringify({ status: res.status, body: await res.json() }));
process.exit(0);`;

test('a plugin engine the sidecar loaded is a known adapter: PUT /api/vector/config/x is not a 400', async () => {
  const plugins = path.join(root, 'with-engine', 'plugins');
  pluginDir(plugins, 'live-engine', { vectorEngines: [{ name: 'e-live', endpoint: 'http://127.0.0.1:1' }] });
  const result = await runSidecarProbe(path.join(root, 'with-engine'), plugins, probe) as { status: number; body: { error?: string } };
  expect(result.status).not.toBe(400);
  expect(result.status).toBe(404);
  expect(result.body.error).toContain('Unknown vector collection');
}, 30_000);

test('with no plugin engine the same PUT is a 400 naming the unknown adapter', async () => {
  const plugins = path.join(root, 'empty', 'plugins');
  const result = await runSidecarProbe(path.join(root, 'empty'), plugins, probe) as { status: number; body: { error?: string } };
  expect(result.status).toBe(400);
  expect(result.body.error).toContain('unknown adapter "e-live"');
}, 30_000);
