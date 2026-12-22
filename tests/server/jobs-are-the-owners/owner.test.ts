// What the server starts itself is the owner's (src/plugins/standing.ts): a job of an extension may call what a plugin keeps for the owner.
import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { startServer } from '@tests/_support/started-server.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

test('a background job of the server runs for the owner, also from its timer', async () => {
  const data = tempDir('zz-jobs-');
  const server = await startServer({ cmd: ['bun', join(import.meta.dir, 'child.ts')], env: { ORACLE_DATA_DIR: data, ORACLE_REPO_ROOT: data, ORACLE_EMBEDDER: 'none' } });
  try { expect(server.output().match(/JOB .*/g)).toEqual(['JOB start owner=true', 'JOB timer owner=true']); } finally { await server.stop(); }
});
