/**
 * A server owned by one test file: its own port, its own database, torn down after.
 *
 * `compare.test.ts` and `knowledge.test.ts` each carried a near-identical copy of this, and
 * both copies had the same defect — they began with `if (await isUp()) return;`, adopting
 * whatever was already listening and then seeding it through `POST /api/learn`. On a
 * developer machine that is the live Oracle: 616 test documents reached the real corpus
 * between 2026-05-03 and 2026-06-16, indexed, and ranking in real search results.
 *
 * In `knowledge.test.ts` the early `return` skipped **past** the temp data directory created
 * two lines below, so the isolation only ever applied on the path that did not need it.
 *
 * The rule this encodes: **a test never writes to a database it did not create.** The server takes a port from the OS and
 * says which one, so the address below is always the child's own.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '@tests/_support/started-server.ts';

export interface LiveServer {
  baseUrl: string;
  dataDir: string;
  stop(): void;
  post(route: string, body: unknown): Promise<Response>;
}

/**
 * Start a server this suite owns.
 *
 * @param label prefix for the temp data directory, so a leftover is traceable to its suite.
 */
export async function startOwnedServer(
  label: string,
  /** Extra env for suites that need more isolation than a data dir. */
  extraEnv: Record<string, string> = {},
): Promise<LiveServer> {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), `${label}-`));
  const removeData = () => fs.rmSync(dataDir, { recursive: true, force: true });
  const { baseUrl, proc } = await startServer({
    env: {
      ORACLE_DATA_DIR: dataDir,
      ORACLE_DB_PATH: path.join(dataDir, 'oracle.db'),
      // Also point the repo root at the temp dir so a spawned server cannot read or write
      // the developer's real ψ/ vault.
      ORACLE_REPO_ROOT: dataDir,
      ORACLE_CHROMA_TIMEOUT: '3000',
      ...extraEnv,
    },
  }).catch((error) => { removeData(); throw error; });
  return {
    baseUrl,
    dataDir,
    stop() {
      proc.kill();
      removeData();
    },
    post(route, body) {
      return fetch(`${baseUrl}${route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    },
  };
}
