/**
 * What replaced a note is written into the note's own file too (src/learn/mark-file.ts), by every door a person or a tool marks it with, so that an
 * index built from the files alone knows it. The row counts in any case; the answer says when the file was not marked, and why. Who may have it marked
 * is asked in who-marks-a-file.test.ts: here it is the owner, or the token of the private space.
 */
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, dbMod, own, read, repoRoot, seed, write } from '@tests/_support/move-notes-kit.ts';
import { toolContext } from '@tests/_support/note-writers-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { emptyDatabase, everyRow, headers, learn, learnHttp, privateList, replace, run, SPACES, type Space } from '@tests/_support/rebuild-kit.ts';
import { refreshClosed } from '@/indexer/closed-notes.ts';
import { headOf } from '@/indexer/note-head.ts';
import { markFile } from '@/learn/mark-file.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import { createHostDocuments, setHostDocumentsContext } from '@/plugins/sdk/documents.ts';
import { asOwner } from '@/plugins/standing.ts';

beforeEach(() => { clear(); emptyDatabase(); privateList('quokka'); });

const row = (id: string) => dbMod.sqlite.query('SELECT source_file AS file, superseded_by AS "by", superseded_at AS "at", superseded_reason AS reason FROM oracle_documents WHERE id = ?').get(id) as { file: string; by: string | null; at: number | null; reason: string | null };
const mark = (id: string) => { const { by, at, reason } = row(id); return { by, at, reason }; };
const says = (id: string) => headOf(read(row(id).file))?.replaced ?? null;
const put = async (space: Space, id: string, body: object) => (await call('PUT', `/api/learn/${id}`, body, headers(space))).body;
const without = (text: string) => text.replace(/^arra_superseded_\w+:.*\n/gm, '');
const pair = async (space: Space, text = 'lamp') => [await learn(space, `the old ${text}`), await learn(space, `the new ${text}`)] as const;

for (const space of SPACES) {
  test(`the tool, the plugin SDK and REST mark the old note's file in ${space}, and change nothing else of it`, async () => {
    const doors = {
      tool: (old: string, by: string) => replace(space, old, by, 'said better: "twice"'),
      sdk: async (old: string, by: string) => {
        setHostDocumentsContext(async () => toolContext());
        try { return await asOwner(() => runWithTenant(space, () => createHostDocuments({ supersede: true } as never).supersede!(old, by, 'said better'))) as Record<string, unknown>; } finally { setHostDocumentsContext(null); }
      },
      rest: (old: string, by: string) => put(space, old, { supersededBy: by, supersededReason: 'said better' }),
    };
    for (const [door, set] of Object.entries(doors)) {
      const [old, by] = await pair(space, door), before = read(row(old).file), newer = read(row(by).file);
      expect(await set(old, by)).toMatchObject({ file_marked: true });
      expect(says(old)).toEqual(mark(old));
      expect(says(old)?.by).toBe(by);
      expect(without(read(row(old).file))).toBe(before);
      expect(read(row(by).file)).toBe(newer);
    }
  });
}

test('the mark is taken away over REST: the lines go, and the file is as it was, byte for byte', async () => {
  for (const space of SPACES) {
    const old = await learnHttp(space, 'an old lamp'), by = await learnHttp(space, 'a new lamp'), before = read(row(old).file);
    await put(space, old, { supersededBy: by, supersededReason: 'said better' });
    expect(read(row(old).file)).not.toBe(before);
    expect(await put(space, old, { supersededBy: null, supersededReason: null })).toMatchObject({ file_marked: true });
    expect(read(row(old).file)).toBe(before);
    expect(await put(space, old, { concepts: ['other'] })).not.toHaveProperty('file_marked'); // says nothing of a mark, so does the answer
  }
});

test('a note that was deleted (it is kept, marked) is not back as a current one when the index is built again', async () => {
  const id = await learnHttp('default', 'a lamp nobody wants');
  expect((await call('DELETE', `/api/learn/${id}`, undefined, headers('default'))).body).toMatchObject({ deleted: 'soft', file_marked: true });
  const before = mark(id);
  expect(before.at).toBeGreaterThan(0);
  expect(says(id)).toEqual(before);
  emptyDatabase();
  await run();
  expect(mark(id)).toEqual(before);
});

test('a file that cannot be written: the mark counts, the answer says the file was not marked, and the same call makes up for it', async () => {
  const [old, by] = await pair('default'), folder = path.join(repoRoot, path.dirname(row(old).file)), before = read(row(old).file);
  fs.chmodSync(folder, 0o555);
  let answer: Record<string, unknown>;
  try { answer = await replace('default', old, by, 'said better'); } finally { fs.chmodSync(folder, 0o755); }
  expect(answer).toMatchObject({ success: true, file_marked: false });
  expect(String(answer.file_note)).toMatch(/could not be written \(E[A-Z]+\)/);
  expect(JSON.stringify(answer)).not.toContain(repoRoot);
  expect(row(old).by).toBe(by);
  expect(read(row(old).file)).toBe(before);
  expect(await replace('default', old, by)).toMatchObject({ unchanged: true, file_marked: true });
  expect(says(old)).toEqual(mark(old));
});

test('a file that holds several notes is not written, nor one the row only points at, nor a place outside the notes', async () => {
  const [old, by] = await pair('default');
  const file = row(old).file, several = 'ψ/memory/learnings/2026-12-01_several.md', text = '# several\n\nthe first\n\nthe second\n';
  for (const id of ['learning_2026-12-01_several', 'another_note']) seed({ id, sourceFile: several, createdBy: 'oracle_learn', content: text });
  write(several, text);
  expect(await replace('default', 'learning_2026-12-01_several', by)).toMatchObject({ success: true, file_marked: false, file_note: expect.stringContaining('more than this note') });
  expect(read(several)).toBe(text);

  const before = read(file);
  seed({ id: 'points_at_it', sourceFile: file, createdBy: 'oracle_learn', content: 'other words' });
  expect(await replace('default', 'points_at_it', by)).toMatchObject({ file_marked: false });
  expect(read(file)).toBe(before);

  write('elsewhere.md', 'the words of plugin_doc');
  for (const [id, sourceFile] of [['plugin_doc', 'plugin/tide/1'], ['up_and_out', 'ψ/memory/../../elsewhere.md']]) {
    seed({ id: id!, sourceFile: sourceFile!, createdBy: 'oracle_learn', content: 'the words of plugin_doc' });
    expect(await replace('default', id!, by)).toMatchObject({ success: true, file_marked: false });
  }
  expect(read('elsewhere.md')).toBe('the words of plugin_doc');
});

test('a file that is closed, one a document of other words names, and one that is not UTF-8 text stay as they are, byte for byte', async () => {
  const { sqlite } = dbMod, by = await learn('default', 'the new lamp'), file = 'ψ/memory/learnings/2026-12-01_old-lamp.md', id = 'learning_2026-12-01_old-lamp', text = '# Old lamp\n\nthe words of the old lamp\n';
  seed({ id, sourceFile: file, createdBy: 'oracle_learn', content: text, file: true });
  seed({ id: 'learning_hers', sourceFile: file, createdBy: 'oracle_learn', content: text }); own('learning_hers', 'quokka'); // a tool of hers stored a note on it
  refreshClosed(sqlite, repoRoot);
  sqlite.query('UPDATE oracle_documents SET superseded_by = ?, superseded_at = 1 WHERE id = ?').run(by, id);
  expect(asOwner(() => runWithTenant('default', () => markFile(sqlite, id)))).toEqual({ file_marked: false, file_note: 'the file is not this space\'s' });
  expect(read(file)).toBe(text);

  const hand = 'ψ/memory/learnings/2026-12-01_by-hand.md';
  write(hand, '# By hand\n\nwritten by a person, in no index yet\n');
  seed({ id: 'says_something_of_it', sourceFile: hand, createdBy: 'oracle_learn', content: 'what somebody says about it' });
  expect(await replace('default', 'says_something_of_it', by)).toMatchObject({ success: true, file_marked: false, file_note: 'the document only points at the file' });
  expect(read(hand)).toBe('# By hand\n\nwritten by a person, in no index yet\n');

  const latin = 'ψ/memory/learnings/2026-12-01_latin.md', bytes = Buffer.concat([Buffer.from('# Caf'), Buffer.from([0xe9]), Buffer.from('\n\nthe words\n')]), at = path.join(repoRoot, latin);
  seed({ id: 'learning_2026-12-01_latin', sourceFile: latin, createdBy: 'oracle_learn', content: bytes.toString('utf-8') });
  fs.writeFileSync(at, bytes);
  expect(await replace('default', 'learning_2026-12-01_latin', by)).toMatchObject({ success: true, file_marked: false, file_note: 'the file is not UTF-8 text' });
  expect(fs.readFileSync(at).equals(bytes)).toBe(true);
});

test('a named space marks its own copy of a shared note, and the shared note\'s file stays as it is', async () => {
  const old = await learn('default', 'a shared lamp'), file = row(old).file, before = read(file);
  await run('blue');
  const by = await learn('blue', 'a lamp of blue');
  expect(await replace('blue', `blue:${old}`, by)).toMatchObject({ success: true, file_marked: false });
  expect(read(file)).toBe(before);
  expect(row(old).by).toBeNull();
});

test('sections of one note are its own: the note is marked, and after a rebuild every section is', async () => {
  const text = `the long lamp\n\n${Array.from({ length: 30 }, (_, i) => `Line ${i} of the lamp: ${'made-up words fill the line. '.repeat(4)}\n`).join('\n')}\n## What was found\n\nIt burns.\n`;
  const old = await learn('default', text), by = await learn('default', 'the short lamp');
  await run();
  expect(await replace('default', old, by, 'shorter')).toMatchObject({ file_marked: true });
  emptyDatabase();
  await run();
  const rows = everyRow().filter((known) => known.file.includes('the-long-lamp'));
  expect(rows.length).toBeGreaterThan(1);
  expect(new Set(rows.map((known) => `${known.by} ${known.reason}`))).toEqual(new Set([`${by} shorter`]));
});
