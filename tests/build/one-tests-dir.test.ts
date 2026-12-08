/**
 * One tests folder. The server's tests live under tests/ (tests/unit/ mirrors src/), never beside the code:
 * 253 files left the __tests__ folders under src/ and src/integration on 2026-12-08. A test file under src/ fails here.
 * frontend/, cli/, tools/ and workers/ are separate packages and keep their own tests.
 */
import { expect, test } from 'bun:test';

test('no test file and no __tests__ folder lives under src/', () => {
  const tracked = Bun.spawnSync(['git', 'ls-files', 'src']).stdout.toString().split('\n');
  const strays = tracked.filter((file) => /(^|\/)__tests__\//.test(file) || /\.(test|spec)\.(ts|tsx|mjs)$/.test(file));
  expect(strays).toEqual([]);
});
