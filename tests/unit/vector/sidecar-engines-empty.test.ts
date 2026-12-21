/**
 * #3160: an empty plugin dir must not stop the vector sidecar booting. The loader registers nothing and the sidecar's root
 * answers status ok. Child process, temp HOME / plugin dir / data dir / cwd, as in sidecar-engines-boot.test.ts.
 */
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runSidecarProbe, sidecarEntry } from '@tests/unit/vector/_sidecar-child.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-sidecar-empty-'));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

test('an empty plugin dir registers no engine and the sidecar still answers / with status ok', async () => {
  const plugins = path.join(root, 'plugins');
  const loader = path.resolve(import.meta.dir, '../../../src/vector/sidecar-engines.ts');
  const probe = `const m = await import(${JSON.stringify(sidecarEntry)});
const { registerSidecarVectorEngines } = await import(${JSON.stringify(loader)});
const sync = await registerSidecarVectorEngines({ dirs: [${JSON.stringify(plugins)}] });
const res = await m.createVectorServerApp().handle(new Request('http://localhost/'));
console.log('PROBE ' + JSON.stringify({ registered: sync.registered, httpStatus: res.status, status: (await res.json()).status }));
process.exit(0);`;
  expect(await runSidecarProbe(root, plugins, probe)).toEqual({ registered: [], httpStatus: 200, status: 'ok' });
}, 30_000);
