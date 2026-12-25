import { expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createSmokeEnv, removeSmokeEnv } from './_helpers.ts';

test('smoke env cleanup is idempotent and leaves no temp tree behind', () => {
  const smoke = createSmokeEnv('helper-cleanup');
  expect(existsSync(join(smoke.repoRoot, 'ψ'))).toBe(true);
  expect(smoke.env.ORACLE_API_TOKEN).toBe('');
  expect(smoke.env.ORACLE_EMBEDDER).toBe('none');

  removeSmokeEnv(smoke.root);
  expect(existsSync(smoke.root)).toBe(false);
  expect(() => removeSmokeEnv(smoke.root)).not.toThrow();
});

