import { afterAll, expect, test } from 'bun:test';
import { runCli, sandbox } from '@tests/indexer/retro-rekey/harness.ts';

test('--assume-reread is refused together with --apply: a projection is never written', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  expect((await runCli(sb.dbPath, '--apply', '--assume-reread')).code).toBe(2);
}, 60_000);
