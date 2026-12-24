// Notes an older build distilled from a private space's trace: row and file in the default space. The move hands them to
// the trace's space, or leaves and lists them. Rows as that build wrote them, short and long.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import { found, longText, reindex, runWithTenant, spacesOf } from '@tests/_support/space-notes-kit.ts';
import { clear, count, dbMod, exists, move, plan, read, readFrom, readIn, sourceOf } from '@tests/_support/move-notes-kit.ts';
import { buildLearningMarkdown } from '@/learn/markdown.ts';
import { indexableBody } from '@/indexer/frontmatter.ts';
import { replaceDocumentPointers } from '@/search/pointer-index.ts';

beforeEach(clear);
const now = Date.now();
const traceOf = (id: string, space: string, noteId: string | null) => dbMod.db.insert(dbMod.traceLog).values({
  traceId: id, tenantId: space, query: 'q', status: 'distilled', distilledToId: noteId, distilledAt: now, createdAt: now - 5000, updatedAt: now }).run();

/** What persistLearningDoc of the old build did for POST /api/traces/:id/distill, in the default space whoever asked. */
function distilledBefore(word: string, text: string, traceId = `t-${word}`): string {
  const id = `learning_2026-12-02_${word}`, file = `ψ/memory/learnings/2026-12-02_${word}.md`;
  const body = buildLearningMarkdown({ id, pattern: text, title: text.split('\n')[0]!, concepts: ['trace', 'awakening'], createdAt: new Date(now), source: `Trace awakening ${traceId}`, footer: '*Added via Oracle Learn*' });
  runWithTenant('default', () => {
    fs.mkdirSync(`${process.env.ORACLE_REPO_ROOT}/ψ/memory/learnings`, { recursive: true });
    fs.writeFileSync(`${process.env.ORACLE_REPO_ROOT}/${file}`, body);
    dbMod.sqlite.prepare(`INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by) VALUES (?, 'learning', ?, '["trace","awakening"]', ?, ?, ?, 'oracle_learn')`).run(id, file, now, now, now);
    dbMod.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, indexableBody(body), 'trace awakening');
    dbMod.sqlite.prepare('INSERT INTO learn_log (document_id, pattern_preview, source, concepts, created_at) VALUES (?, ?, ?, ?, ?)').run(id, text.slice(0, 100), `Trace awakening ${traceId}`, '[]', now);
    replaceDocumentPointers(dbMod.sqlite, { documentId: id, tenantId: 'default', content: text, concepts: ['trace', 'awakening'], timestamp: now });
  });
  return id;
}

for (const [length, make] of [['short', (word: string) => `The ${word} lesson\n\nkeep the ${word} dry`], ['long', longText]] as const) {
  test(`a ${length} distilled note goes to its trace's space, with everything kept for it, and its copies go`, async () => {
    const id = distilledBefore(`${length}reed`, make(`${length}reed`));
    traceOf(`t-${length}reed`, 'relic', id);
    process.env.ORACLE_PRIVATE_SPACES = '';
    await reindex(); // the old build knew nothing of whose it was: parts of it became default's rows
    process.env.ORACLE_PRIVATE_SPACES = 'relic';
    const before = found(`${length}reed`, 'default');
    expect(before).toContain(id);
    if (length === 'long') expect(before.length).toBeGreaterThan(1);
    expect(plan().distilled).toEqual({ give: [id], unsure: [] });
    expect(count()).toMatchObject({ distilled: 1, copies: before.length - 1 });
    expect(move()).toMatchObject({ moved: 1, given: 1, copies: before.length - 1 });
    expect(found(`${length}reed`, 'default')).toEqual([]);
    expect(spacesOf(id)).toMatchObject({ row: 'relic', learnLog: ['relic'], pointers: ['relic'] });
    expect(await readFrom('relic', id)).toMatchObject({ source: 'file' });
    expect(read(sourceOf(id)!)).toContain(`${length}reed`);
    for (const who of ['default', 'cedar', undefined]) expect(await readIn(who, id)).toBe('');
    expect(dbMod.sqlite.prepare('SELECT count(*) AS n FROM indexing_jobs WHERE doc_id LIKE ?').get(`%${length}reed%`)).toEqual({ n: 0 });
    await reindex();
    expect(found(`${length}reed`, 'default')).toEqual([]);
    expect(plan().distilled).toEqual({ give: [], unsure: [] });
  });
}

test('a note default had before the trace, one of two spaces, and one whose trace is gone are left and listed', () => {
  const older = distilledBefore('older', 'default knew this'), both = distilledBefore('both', 'two traces'), lost = distilledBefore('lost', 'no trace');
  dbMod.sqlite.prepare('UPDATE oracle_documents SET created_at = ? WHERE id = ?').run(now - 86_400_000, older);
  traceOf('t-older', 'relic', older);
  traceOf('t-both', 'relic', both);
  traceOf('t-both2', 'cedar', both);
  expect(plan().distilled).toEqual({ give: [], unsure: [both, older, lost] });
  expect(move().moved).toBe(0);
  for (const id of [older, both, lost]) expect(exists(sourceOf(id)!)).toBe(true);
});

test('a distilled note of a space that is not private stays, and a file that is gone does not stop the row', async () => {
  traceOf('t-open', 'cedar', distilledBefore('open', 'open words'));
  const id = distilledBefore('gone', 'gone words');
  traceOf('t-gone', 'relic', id);
  fs.unlinkSync(`${process.env.ORACLE_REPO_ROOT}/${sourceOf(id)}`);
  expect(move()).toMatchObject({ moved: 0, given: 1 });
  expect(spacesOf(id).row).toBe('relic');
  expect(await readIn('default', id)).toBe('');
});
