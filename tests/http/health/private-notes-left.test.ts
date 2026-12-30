// A server that starts on data of an older build says in /api/health that private notes lie outside their space, and does
// so by itself: src/server.ts starts the count once it listens (src/server/private-notes-left.ts).
import { afterAll, expect, test } from 'bun:test';
import { dbPath, oldNote, repoRoot } from '@tests/_support/move-notes-kit.ts';
import { startOwnedServer, type LiveServer } from '../_live-server.ts';

let server: LiveServer | undefined;
afterAll(() => server?.stop());

test('the field is there without a token, soon after the start', async () => {
  oldNote('learning_2026-12-08_fernstart');
  server = await startOwnedServer('arra-private-left', { ORACLE_DB_PATH: dbPath, ORACLE_REPO_ROOT: repoRoot, ORACLE_PRIVATE_SPACES: 'relic', ORACLE_TENANT_TOKENS: 'relic=relic-test-token' });
  let field: { status?: string } | undefined;
  for (let i = 0; i < 50 && field?.status !== 'warning'; i += 1) {
    field = (await (await fetch(`${server.baseUrl}/api/health`)).json()).privateNotes;
    if (field?.status !== 'warning') await Bun.sleep(200);
  }
  expect(field).toMatchObject({ status: 'warning', copies: 0, files: 1 });
}, 30_000);
