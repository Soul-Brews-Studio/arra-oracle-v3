// The list of private spaces is in the server's environment. A vault command started in a shell without it copies nothing.
import { beforeAll, expect, test } from 'bun:test';
import path from 'node:path';
import { dbMod, seed } from '@tests/_support/note-writers-kit.ts';
import { filesIn, makeRepo, makeVault, put, vault } from './_kit.ts';

let app: string;
beforeAll(() => {
  makeVault();
  app = makeRepo('app');
  put(app, 'ψ/memory/learnings/2026-12-01_hushrelic.md', 'the hushrelic note\n');
  put(vault, 'github.com/acme/app/ψ/memory/learnings/2026-12-02_hushrelic.md', 'the hushrelic copy\n');
  seed({ id: 'learning_2026-12-01_hushrelic', sourceFile: 'ψ/memory/learnings/2026-12-01_hushrelic.md', createdBy: 'oracle_learn' });
  dbMod.sqlite.query("UPDATE oracle_documents SET tenant_id = 'relic'").run();
});
const run = (command: string, env: Record<string, string> = {}) => {
  const { ORACLE_PRIVATE_SPACES: _, ...rest } = process.env as Record<string, string>;
  const done = Bun.spawnSync([process.execPath, 'src/vault/cli.ts', command], { cwd: path.resolve(import.meta.dir, '../../../..'), env: { ...rest, ORACLE_REPO_ROOT: app, ...env } });
  return { code: done.exitCode, out: done.stdout.toString() + done.stderr.toString() };
};

test.each(['sync', 'pull', 'migrate'])('oracle-vault %s without the list: refused, no file is touched', (command) => {
  const before = filesIn(app, vault);
  const { code, out } = run(command);
  expect(code).not.toBe(0);
  expect(out).toContain('ORACLE_PRIVATE_SPACES is not set here');
  expect(filesIn(app, vault)).toEqual(before);
});

test('a list that is set, also to nothing, is an answer', () => {
  expect(run('sync', { ORACLE_PRIVATE_SPACES: 'relic' }).out).not.toContain('is not set here');
  expect(run('pull', { ORACLE_PRIVATE_SPACES: '' }).code).toBe(0);
});
