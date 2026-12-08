import { expect, test } from 'bun:test';
import { runGate } from '../../../scripts/plugin-split-gate.ts';
import { find, plugin } from './fixture.ts';

test('a well-formed plugin passes every check; only the golden and index notes are warnings', async () => {
  const r = await runGate({ dir: plugin(), urls: ['GET /api/sample', 'POST /api/sample/7'], tools: ['oracle_sample'] });
  expect(r.checks.filter((c) => c.level === 'fail')).toEqual([]);
  expect(r.ok).toBe(true);
  expect(r.checks.filter((c) => c.level === 'warn').map((c) => c.name).sort()).toEqual(['golden', 'index']);
  expect(find(r.checks, 'handlers').detail).toContain('3 handlers');
});

test('a folder that does not exist fails at the loader check', async () => {
  const r = await runGate({ dir: '/nonexistent/plugin-split-gate-x' });
  expect(r.ok).toBe(false);
  expect(r.checks[0]).toMatchObject({ name: 'loader', level: 'fail' });
});
