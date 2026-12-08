/**
 * The browser half of the plugin SDK reports the server's number (`window.arraHost.sdk.version`).
 * 0.2.3 shipped on the server while the frontend still said 0.2.2, and nothing stopped the merge: the
 * frontend test that checks it lives in `frontend/src/`, a group the mergers did not run. This copy sits
 * in `tests/build/`, which every gate runs, and reads the frontend file as text (no browser imports).
 */
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SDK_VERSION } from '@/plugins/sdk/version.ts';

test('frontend/src/plugins/host.ts SDK_VERSION equals src/plugins/sdk/version.ts SDK_VERSION', () => {
  const source = readFileSync(join(import.meta.dir, '..', '..', 'frontend/src/plugins/host.ts'), 'utf8');
  const frontend = /export const SDK_VERSION = '([^']+)'/.exec(source)?.[1];
  expect(frontend, 'frontend SDK_VERSION not found').toBeDefined();
  expect(frontend, 'bump both: src/plugins/sdk/version.ts and frontend/src/plugins/host.ts').toBe(SDK_VERSION);
});
