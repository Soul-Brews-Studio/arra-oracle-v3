// The other half of a-private-token-takes-no-words.test.ts. An old private note lay in the shared folder, and a copy of it may lie there still, under a
// name nobody knows. It stays closed whatever is done to the note's row since: other words, a mark, a tier. The door that changes the words keeps
// the hash of the first ones (src/indexer/note-words.ts).
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { setEnv } from '@tests/_support/env-undo.ts';
import { headersOf, learnIn, longText, reindex } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, dbMod, move, oldNote, plan, read, repoRoot, seed, write } from '@tests/_support/move-notes-kit.ts';
import { refreshClosed } from '@/indexer/closed-notes.ts';
import { FIRST_WORDS, keepFirstWords } from '@/indexer/note-words.ts';
import { removeDocuments } from '@/indexer/remove-documents.ts';

const { sqlite } = dbMod, relic = headersOf('relic'), DAY = 86_400_000, WORD = 'thistledown', ID = 'learning_2026-11-01_vole', FILE = 'ψ/memory/learnings/2026-11-01_vole.md', COPY = 'ψ/memory/learnings/second-name.md';
const TEXT = longText(WORD), kept = (id = ID) => (sqlite.query('SELECT value AS v FROM settings WHERE key = ?').get(FIRST_WORDS + id) as { v: string } | null)?.v;
const at = (file: string) => path.join(repoRoot, file);
/** What an index run of an older build made of a file for the default space, after the note was there. */
const indexed = (sourceFile: string, id: string, createdBy = 'indexer') => { seed({ id, sourceFile, createdBy, content: TEXT }); sqlite.query('UPDATE oracle_documents SET created_at = ?1, indexed_at = ?1, updated_at = ?1 WHERE id = ?2').run(Date.now() - 5 * DAY, id); };
beforeEach(() => {
  clear(); process.env.ORACLE_PRIVATE_SPACES = 'relic';
  dbMod.setSetting('private_handoffs_before', String(Date.now() - 3 * DAY));
  oldNote(ID, TEXT);
});

/** Where a copy of the note is; answers the ids of the rows others have of it. */
const COPIES: Record<string, () => string[]> = {
  'the file has a new name': () => { fs.renameSync(at(FILE), at(COPY)); return []; },
  'the file has a new name, and an old run read it': () => { fs.renameSync(at(FILE), at(COPY)); indexed(COPY, 'learning_second-name'); return ['learning_second-name']; },
  'a second copy beside the file': () => { fs.copyFileSync(at(FILE), at(COPY)); return []; },
  'a second copy, and the file was written anew by hand': () => { fs.copyFileSync(at(FILE), at(COPY)); write(FILE, '# Vole\n\nother words by now, long enough to be known again\n'); return []; },
  'a second copy that an old run read, and the file is gone': () => { fs.renameSync(at(FILE), at(COPY)); for (const [n, part] of [TEXT.slice(0, 900), TEXT.slice(900)].entries()) { indexed(COPY, `learning_second-name_${n}`); sqlite.query('UPDATE oracle_fts SET content = ? WHERE id = ?').run(part, `learning_second-name_${n}`); } return ['learning_second-name_0', 'learning_second-name_1']; },
  'an old mine run read it, and no file is left': () => { fs.unlinkSync(at(FILE)); indexed('mine/attic/second-name.md', 'mine-1', 'mine'); return ['mine-1']; },
};
const patch = (method: string, route: string, body: object) => call(method, `${route}/${encodeURIComponent(ID)}`, body, relic);
const CHANGES: Record<string, () => Promise<unknown>> = {
  'nothing': async () => {},
  'PATCH /api/doc': () => patch('PATCH', '/api/doc', { content: 'other words' }),
  'PUT /api/learn': () => patch('PUT', '/api/learn', { pattern: 'other words' }),
  'other words twice': async () => { await patch('PATCH', '/api/doc', { content: 'other words' }); await patch('PUT', '/api/learn', { pattern: 'still others' }); },
  'a mark': async () => { const by = await learnIn('relic', 'the note that replaces it'); return patch('PUT', '/api/learn', { supersededBy: by, supersededReason: 'better' }); },
  'other concepts': () => patch('PATCH', '/api/doc', { concepts: ['mole'] }),
};

for (const [where, make] of Object.entries(COPIES)) test(`${where}: closed whatever becomes of the row`, async () => {
  for (const [what, change] of Object.entries(CHANGES)) {
    clear(); dbMod.setSetting('private_handoffs_before', String(Date.now() - 3 * DAY)); oldNote(ID, TEXT);
    const ids = make(), answer = await change() as { status: number } | undefined;
    expect([what, answer?.status ?? 200]).toEqual([what, 200]);
    refreshClosed(sqlite, repoRoot);
    const look = async (when: string) => { for (const who of ['default', undefined, 'cedar']) expect([what, when, who, await shownTo(who, COPY, ids, WORD)]).toEqual([what, when, who, []]); };
    await look('at once');
    await reindex();
    await look('after an index run');
    const { alike, stale, left, files } = plan(), rows = ids.filter((id) => sqlite.query('SELECT 1 FROM oracle_documents WHERE id = ?').get(id));
    expect([what, alike.length + stale.length + left.length + files.length > 0 || (ids.length > 0 && rows.length === 0)]).toEqual([what, true]); // and the owner is told, or the run took it out
  }
}, 60_000);

test('the renamed file is still known as the note\'s own after other words: the move takes it into her folder', async () => {
  fs.renameSync(at(FILE), at(COPY));
  await CHANGES['PATCH /api/doc']!();
  expect(plan().files.map(({ from }) => from)).toEqual([COPY]);
  move();
  const now = (sqlite.query('SELECT source_file AS f FROM oracle_documents WHERE id = ?').get(ID) as { f: string }).f;
  expect([now.startsWith('ψ/tenants/relic/'), read(now).endsWith(TEXT), fs.existsSync(at(COPY))]).toEqual([true, true, false]);
});

test('kept once and for good, as a hash, also of a deleted note; of a note without words that it has none; gone when the note is taken out', async () => {
  await CHANGES['other concepts']!();
  expect(kept()).toBeUndefined();
  await CHANGES['PATCH /api/doc']!();
  const first = kept()!;
  expect([JSON.parse(first).length, first.length < 60, first.includes(WORD)]).toEqual([2, true, false]);
  await CHANGES['PUT /api/learn']!();
  await CHANGES['PATCH /api/doc']!();
  keepFirstWords(sqlite, ID);
  expect(kept()).toBe(first);
  expect((await call('DELETE', `/api/learn/${ID}`, undefined, relic)).status).toBe(200);
  await CHANGES['PATCH /api/doc']!();
  expect(kept()).toBe(first); // a page that only has the note's name is told from a copy by it
  sqlite.query('DELETE FROM settings WHERE key = ?').run(FIRST_WORDS + ID); // a build that kept nothing deleted it
  expect((await call('DELETE', `/api/learn/${ID}`, undefined, relic)).status).toBe(200);
  sqlite.query('DELETE FROM settings WHERE key = ?').run(FIRST_WORDS + ID);
  await CHANGES['PATCH /api/doc']!(); // words again, on a note that had none left
  expect(kept()).toBe('null');
  removeDocuments(dbMod, [ID]);
  expect(kept()).toBeUndefined();
});

test('a note of the default space, or of a named one that is not private, leaves nothing there', async () => {
  const owner = ['made', 'up', 'owner'].join('-'), undo = setEnv({ ORACLE_MCP_HTTP_TOKEN: owner }); // a note of theirs is changed by the owner of the server
  try {
    for (const space of ['default', 'cedar']) {
      const id = await learnIn(space, `words of ${space}`);
      expect((await call('PATCH', `/api/doc/${encodeURIComponent(id)}`, { content: 'other words' }, { ...(space === 'default' ? {} : headersOf(space)), authorization: `Bearer ${owner}` })).status).toBe(200);
      expect(kept(id)).toBeUndefined();
    }
  } finally { undo(); }
  expect(sqlite.query("SELECT count(*) AS n FROM settings WHERE key LIKE 'private_first_words%'").get()).toEqual({ n: 0 });
});
