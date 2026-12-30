/**
 * A file whose head says that a private space wrote it (src/indexer/whose-file.ts) is closed at every door, wherever it was carried to, also on a server
 * that has not been told yet which spaces are private: readers, walks, exports, and the ways to put a row on a file somebody names. The open file beside it
 * goes through each of them.
 */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, dbMod, read, repoRoot, root, write } from '@tests/_support/move-notes-kit.ts';
import { call, READERS } from '@tests/_support/space-files-kit.ts';
import { emptyDatabase, learn, privateList, run, spacesWith } from '@tests/_support/rebuild-kit.ts';
import { mayShare } from '@/arra/share-owner.ts';
import { indexVaultFiles } from '@/arra/vault-index.ts';
import { openNotes } from '@/cli/okf/open-notes.ts';
import { sweepHuginn } from '@/huginn/sweep.ts';
import { mineFolder } from '@/indexer/mine.ts';
import { indexLearnFile } from '@/plugins/sdk/documents-index.ts';
import { loadVaultVectorDocuments } from '@/routes/vector/indexer-source.ts';
import { withoutPrivateFiles } from '@/vault/private-copies.ts';

const HERS = 'mossgate', OPEN = 'harbour', DB = process.env.ORACLE_DB_PATH!;
const [NOTE, LEARN, HANDOFF, RETRO] = ['ψ/memory/learnings/2026-12-01_carried.md', 'ψ/learn/acme/widgets/carried.md', 'ψ/inbox/handoff/2026-12-01_10-00_carried.md', 'ψ/memory/retrospectives/2026-12/01/10.00_carried.md'] as const;
const FILES = [NOTE, LEARN, HANDOFF, RETRO], beside = (file: string) => file.replace('carried', 'plain');
const LISTS = ['quokka', undefined] as const, said = (list?: string) => (list ? 'she is known as private' : 'nobody has said so yet');

beforeEach(() => {
  clear(); emptyDatabase();
  dbMod.setSetting('private_handoffs_before', String(Date.parse('2026-11-01'))); // private spaces have had folders of their own since then: a later handoff here is an open one
  for (const file of FILES) {
    write(file, `---\ntitle: Carried\narra_space: quokka\narra_private: true\n---\n\n# Carried\n\nthe ${HERS} words of ${path.dirname(file)}\n`);
    write(beside(file), `---\ntitle: Plain\n---\n\n# Plain\n\nthe ${OPEN} words of ${path.dirname(file)}\n`);
  }
});
afterAll(() => privateList('quokka'));

for (const list of LISTS) {
  for (const [reader, ask] of Object.entries(READERS)) test(`${reader}: no word of it and not its name, ${said(list)}`, async () => {
    privateList(list);
    for (const file of [NOTE, HANDOFF]) for (const who of [undefined, 'default', 'blue', '*']) {
      expect([who, (await ask(who, file)).match(/mossgate|_carried/)?.[0]]).toEqual([who, undefined]);
    }
    const open = (await Promise.all([NOTE, HANDOFF].map((file) => ask(undefined, beside(file))))).join('\n');
    expect(open).toMatch(/harbour|_plain/);
  });

  const mine = (dir: string) => () => mineFolder({ dir: path.join(repoRoot, dir), dbPath: DB } as never);
  const vaultFiles = () => [...FILES, ...FILES.map(beside)].map((rel) => ({ rel, content: read(rel) }));
  const WALKS: Record<string, () => unknown> = {
    'an index run': () => run(), 'an index run of another space': () => run('blue'), 'mine of the root': mine('.'), 'mine of ψ': mine('ψ'), 'mine of one folder': mine('ψ/memory/learnings'),
    'the sweep of new files': () => sweepHuginn({ sessionDirs: [], repoRoot, statePath: path.join(root, `sweep-${list}.json`), now: Date.now() + 1000, lookbackHours: 1 } as never),
    'documents.index of a plugin': async () => { for (const file of [LEARN, beside(LEARN)]) await indexLearnFile(path.join(repoRoot, file)); },
    'the index of a vault': () => indexVaultFiles(dbMod.sqlite, `org-${list}`, vaultFiles()),
  };
  for (const [walk, start] of Object.entries(WALKS)) test(`${walk} makes no row of it, ${said(list)}`, async () => {
    privateList(list);
    await start();
    expect(spacesWith(HERS)).toEqual([]);
    expect(spacesWith(OPEN)).toHaveLength(1);
  });

  const EXPORTS: Record<string, () => string> = {
    'a vector build': () => loadVaultVectorDocuments(repoRoot, DB).docs.map((doc) => doc.document).join('\n'),
    'a vector build without a database': () => loadVaultVectorDocuments(repoRoot, path.join(root, 'none.db')).docs.map((doc) => doc.document).join('\n'),
    'a bundle': () => openNotes(path.join(repoRoot, 'ψ'), vaultFiles().map(({ rel, content }) => ({ relPath: rel.slice(2), content }))).map((doc) => doc.content).join('\n'),
    'a copy into a vault': () => withoutPrivateFiles(dbMod.sqlite, [...FILES, ...FILES.map(beside)].map((rel) => ({ relativePath: rel, fullPath: path.join(repoRoot, rel) }))).map(({ fullPath }) => fs.readFileSync(fullPath, 'utf-8')).join('\n'),
    'a share': () => [NOTE, beside(NOTE)].filter((file) => mayShare(dbMod.sqlite, path.join(repoRoot, file), [])).map(read).join('\n'),
  };
  for (const [name, text] of Object.entries(EXPORTS)) test(`${name} has nothing of it, ${said(list)}`, () => {
    privateList(list);
    expect(text()).toContain(OPEN);
    expect(text()).not.toContain(HERS);
  });

  test(`no caller puts a row on it by its name, ${said(list)}`, async () => {
    privateList(list);
    const id = await learn('default', 'a note to be pointed elsewhere');
    const answers = [
      await call('PUT', `/api/learn/${id}`, { sourceFile: NOTE }), await call('POST', '/api/learn', { pattern: 'x', sourceFile: NOTE }),
      await call('POST', '/api/doc', { type: 'learning', content: 'x', source_file: NOTE }), await call('POST', '/api/doc', { type: 'learning', id: 'x', content: 'x', source_file: NOTE }),
    ];
    for (const { status } of answers) expect([400, 403, 409]).toContain(status);
    expect(dbMod.sqlite.query('SELECT COUNT(*) AS n FROM oracle_documents WHERE source_file = ?').get(NOTE)).toEqual({ n: 0 });
    expect((await call('PUT', `/api/learn/${id}`, { sourceFile: beside(NOTE) })).status).toBe(200);
  });
}

test('a link inside ψ into the folder of a space nobody has called private yet: no other run follows it', async () => {
  privateList(undefined);
  write('ψ/tenants/numbat/memory/learnings/2026-12-01_theirs.md', '# Theirs\n\nthe bracken words\n'); // an old file: its head says nothing
  fs.symlinkSync(path.join(repoRoot, 'ψ/tenants/numbat/memory/learnings'), path.join(repoRoot, 'ψ/memory/learnings/linked'));
  for (const space of [undefined, 'blue']) await run(space);
  for (const dir of ['.', 'ψ', 'ψ/tenants', 'ψ/tenants/numbat', 'ψ/memory']) await mineFolder({ dir: path.join(repoRoot, dir), dbPath: DB } as never);
  expect(spacesWith('bracken')).toEqual([]);
  await run('numbat');
  expect(spacesWith('bracken')).toEqual(['numbat']);
});
