// A store call that never ends does not hold a shutdown: the SQLite database is closed and the process is gone before a
// service manager's 5 s limit.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { SHUTDOWN_STORE_WAIT_MS } from '@/lifecycle/shutdown.ts';

const root = path.resolve(import.meta.dir, '../../..');

test('SIGTERM with a hung store call: SQLite closed, the process gone within 5 s', async () => {
  const dir = tempDir('lance-shutdown-'), marker = path.join(dir, 'database-closed');
  const env = { ...process.env, ORACLE_DATA_DIR: dir, ORACLE_DB_PATH: path.join(dir, 'oracle.db') };
  delete (env as Record<string, string | undefined>).ARRA_SHUTDOWN_TIMEOUT_MS;
  delete (env as Record<string, string | undefined>).ARRA_SHUTDOWN_MIN_DRAIN_MS;
  const child = Bun.spawn([process.execPath, path.join(root, 'tests/_support/lance-shutdown-child.ts'), dir, marker], { cwd: root, env, stdout: 'pipe', stderr: 'ignore', timeout: 30_000 });
  const reader = child.stdout.getReader();
  let said = '';
  while (!said.includes('ready')) { const { value, done } = await reader.read(); if (done) break; said += new TextDecoder().decode(value); }
  expect(said).toContain('ready');
  const started = performance.now();
  child.kill('SIGTERM');
  const code = await Promise.race([child.exited, Bun.sleep(5_000).then(() => 'still running')]);
  const took = Math.round(performance.now() - started);
  if (code === 'still running') child.kill('SIGKILL');
  console.log(`[lance-shutdown] exit ${code} after ${took} ms, database closed: ${fs.existsSync(marker)}`);
  expect([code, fs.existsSync(marker)]).toEqual([0, true]);
  expect(took).toBeGreaterThanOrEqual(SHUTDOWN_STORE_WAIT_MS); // it did wait for the store, and then went on
  // and the server runs these very steps, the store's before the database's
  const server = fs.readFileSync(path.join(root, 'src/server.ts'), 'utf8');
  expect(server.indexOf('closeStoresForShutdown()')).toBeGreaterThan(0);
  expect(server.indexOf('closeStoresForShutdown()')).toBeLessThan(server.indexOf('closeDb()'));
}, 60_000);
