import { expect, test } from 'bun:test';

test('the CLI refuses to run without a database named: there is no default to land on', async () => {
  const proc = Bun.spawn(['bun', 'scripts/retro-rekey.ts', '--dry-run'], { stdout: 'pipe', stderr: 'pipe', env: { ...process.env, ORACLE_DB_PATH: '' } });
  expect(await proc.exited).toBe(2);
});
