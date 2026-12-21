/**
 * #3160: the sidecar entry registers the plugin engines before it builds its proxy store, so ORACLE_VECTOR_DB=<plugin engine>
 * gives a store of that engine. Run in a child process: HOME must be a temp dir before start (os.homedir() ignores a later change),
 * so the real plugin dirs of the machine are never read. Plugin dir, data dir and cwd are temp dirs too.
 */
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-sidecar-boot-'));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const entry = path.resolve(import.meta.dir, '../../../src/vector-server.ts');
const probe = `const m = await import(${JSON.stringify(entry)});
const { listVectorEngines } = await import(${JSON.stringify(path.resolve(import.meta.dir, '../../../src/vector/engine-registry.ts'))});
const health = await (await m.createVectorServerApp().handle(new Request('http://localhost/health'))).json();
console.log('PROBE ' + JSON.stringify({ engines: listVectorEngines().map((e) => [e.name, e.plugin]), name: health.name }));
process.exit(0);`;

test('the sidecar boots with the plugin engine registered and its proxy store built on it', async () => {
  const plugins = path.join(root, 'plugins');
  pluginDir(plugins, 'boot-engine', { vectorEngines: [{ name: 'e-boot', endpoint: 'http://127.0.0.1:1' }] });
  for (const dir of ['home', 'data', 'cwd']) fs.mkdirSync(path.join(root, dir), { recursive: true });
  const env: Record<string, string> = { PATH: process.env.PATH ?? '', HOME: path.join(root, 'home'), MAW_PLUGINS_DIR: plugins,
    ORACLE_DATA_DIR: path.join(root, 'data'), ORACLE_DB_PATH: path.join(root, 'data', 'oracle.db'), ORACLE_VECTOR_DB: 'e-boot', VECTOR_PORT: '0' };
  const child = Bun.spawn([process.execPath, '-e', probe], { cwd: path.join(root, 'cwd'), env, stdout: 'pipe', stderr: 'pipe' });
  const out = await new Response(child.stdout).text();
  await child.exited;
  const line = out.split('\n').find((l) => l.startsWith('PROBE '));
  expect(line).toBeDefined();
  expect(JSON.parse(line!.slice(6))).toEqual({ engines: [['e-boot', 'boot-engine']], name: 'e-boot' });
}, 30_000);
