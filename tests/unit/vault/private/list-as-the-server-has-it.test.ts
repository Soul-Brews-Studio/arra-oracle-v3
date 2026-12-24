// A command in a shell without ORACLE_PRIVATE_SPACES, or with another list, takes a private note for a shared one. The server
// writes down at its start which list it has; vault commands, okf and Huginn ask that first.
import { afterEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, repoRoot, write } from '@tests/_support/note-writers-kit.ts';
import { setEnv } from '@tests/_support/env-undo.ts';

const { assertPrivateListSet, rememberPrivateSpaces } = await import('@/vault/private-setting.ts');
const { openNotes } = await import('@/cli/okf/open-notes.ts');
const { captureSpace } = await import('@/huginn/target-space.ts');
const { sqlite } = dbMod;
let undo = () => {};
afterEach(() => { undo(); sqlite.exec("DELETE FROM settings WHERE key = 'private_spaces_seen'; DELETE FROM trace_log"); fs.rmSync(path.join(repoRoot, 'ψ/tenants'), { recursive: true, force: true }); });
const shell = (spaces: string | undefined) => { undo(); undo = setEnv({ ORACLE_PRIVATE_SPACES: spaces, ORACLE_REPO_ROOT: repoRoot }); };
const docs = [{ relPath: 'a.md', content: 'x' }];
const asks: Record<string, () => unknown> = {
  vault: () => assertPrivateListSet(sqlite),
  'okf, a folder in ψ': () => { write('ψ/memory/a.md', 'x'); return openNotes(path.join(repoRoot, 'ψ/memory'), docs); },
  'okf, the repo': () => openNotes(repoRoot, docs),
  huginn: () => captureSpace(),
};

test.each(Object.entries(asks))('%s: refused without the list and with another one', (_name, ask) => {
  shell('relic,cove'); rememberPrivateSpaces(sqlite);
  for (const other of [undefined, '', 'relic']) { shell(other); expect(ask).toThrow('nothing was read or copied'); }
  shell(undefined);
  sqlite.exec("DELETE FROM settings WHERE key = 'private_spaces_seen'");
  dbMod.db.insert(dbMod.traceLog).values({ traceId: 't', tenantId: 'relic', query: 'q', createdAt: 1, updatedAt: 1 }).run(); // no server of this build ran yet: a trace is a sign too
  expect(ask).toThrow('nothing was read or copied');
  shell(''); expect(ask).not.toThrow();
});

test.each(Object.entries(asks).slice(1))('%s: a marked folder is seen, wherever the source starts', (_name, ask) => {
  shell(undefined);
  write('ψ/tenants/relic/.gitignore', '*\n');
  expect(ask).toThrow('ORACLE_PRIVATE_SPACES does not name it');
});

test('a server without private spaces says so, and its commands run without the setting; the record holds no name', () => {
  shell('relic'); rememberPrivateSpaces(sqlite);
  expect(JSON.stringify(sqlite.query("SELECT value FROM settings WHERE key = 'private_spaces_seen'").get())).not.toContain('relic');
  shell(undefined); rememberPrivateSpaces(sqlite);
  dbMod.db.insert(dbMod.traceLog).values({ traceId: 't', tenantId: 'cedar', query: 'q', createdAt: 1, updatedAt: 1 }).run();
  for (const ask of Object.values(asks)) expect(ask).not.toThrow();
});
