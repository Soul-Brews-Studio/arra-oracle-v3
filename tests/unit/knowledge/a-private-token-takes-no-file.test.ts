// The other side of "a file a private tool names is closed to everybody else": who holds the private space's token must not be able to
// close somebody's file by naming it. Every way the space has to put a row on a file, or a trace on it, against files of the default
// space, of a named one and of another private one, in each state a file can be in. tests/build/note-row-writers.test.ts holds the list of ways to the code.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { headersOf, learnIn, reindex } from '@tests/_support/space-notes-kit.ts';
import { call, READERS } from '@tests/_support/space-files-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { toolContext } from '@tests/_support/note-writers-kit.ts';
import { clear, dbMod, plan, repoRoot, runWithTenant, write } from '@tests/_support/move-notes-kit.ts';
import { refreshClosed } from '@/indexer/closed-notes.ts';
import { adoptSessionTraces } from '@/trace/session-adopt.ts';
import { createTrace } from '@/trace/store.ts';
import { createHostDocuments } from '@/plugins/sdk/documents.ts';
import { handleHandoff } from '@/tools/handoff.ts';
import { handleOracleResearchNote } from '@/tools/oracle.ts';
import { handleSupersede } from '@/tools/supersede.ts';
import { handleTierMove } from '@/tools/tiers.ts';
import { handleTierTool } from '@/tools/tier-tool.ts';
import { handleTrace } from '@/tools/trace.ts';

const { sqlite } = dbMod, { handleLearn } = await import('@/tools/learn.ts'), { importVaultDocuments, parseVaultJsonExport } = await import('@/cli/commands/import.ts');
const host = createHostDocuments({ search: false, get: false, list: false, learn: true, supersede: true, index: true, put: true });
const relic = headersOf('relic'), WORD = 'thistledown';
beforeEach(() => { clear(); fs.rmSync(path.join(repoRoot, 'ψ/learn'), { recursive: true, force: true }); fs.mkdirSync(path.join(repoRoot, 'ψ/memory/learnings'), { recursive: true }); process.env.ORACLE_PRIVATE_SPACES = 'relic'; });

const quiet = async (work: () => unknown) => { try { await work(); } catch { /* refused */ } };
const within = (space: string | undefined, work: () => unknown) => quiet(() => runWithTenant(space, work as () => Promise<unknown>));
const own = async (space?: string) => learnIn(space, 'its own words about a mole');
const bare = (file: string) => path.basename(file, '.md');

/** Each way, given the name the caller writes for the file, and the row the owner has on it (if any). */
const doorsOf = (space: string | undefined, who = space ? headersOf(space) : {}): Record<string, (name: string, id?: string) => Promise<void>> => ({
  'POST /api/learn': async (sourceFile) => { await call('POST', '/api/learn', { pattern: 'mine now', sourceFile }, who); },
  'POST /api/learn with the id of its file': async (name) => { for (const id of [`learning_${bare(name)}`, bare(name)]) await call('POST', '/api/learn', { pattern: 'mine now', id }, who); },
  'PUT /api/learn/:id': async (sourceFile) => { await call('PUT', `/api/learn/${await own(space)}`, { sourceFile }, who); },
  'POST /api/doc': async (source_file) => { await call('POST', '/api/doc', { type: 'learning', content: 'mine now', source_file }, who); },
  'POST /api/doc with the id of its file': async (name) => { await call('POST', '/api/doc', { type: 'learning', content: 'mine now', id: `learning_${bare(name)}` }, who); },
  'POST /api/handoff': async (name) => { await call('POST', '/api/handoff', { content: 'mine now', slug: name }, who); },
  'POST /api/research/note': async (name) => { await call('POST', '/api/research/note', { title: name, recommendation: 'mine now', source: name }, who); },
  'POST /api/traces': async (name) => { await call('POST', '/api/traces', { query: 'mine', foundLearnings: [name], foundFiles: [{ path: name, type: 'learning' }] }, who); },
  'oracle_learn': (name) => within(space, () => handleLearn(toolContext(), { pattern: 'mine now', source: name, sourceFile: name, file: name } as never)),
  'host.documents.learn': (sourceFile) => within(space, () => host.learn!({ pattern: 'mine now', sourceFile, id: `plugin-${Date.now()}`, createdBy: 'oracle_learn' })),
  'host.documents.learn with the id of its file': (name) => within(space, () => host.learn!({ pattern: 'mine now', id: `learning_${bare(name)}` })),
  'host.documents.index': (name) => within(space, () => host.index!(path.resolve(repoRoot, name))),
  'host.documents.put': (name) => within(space, () => host.put!([{ id: bare(name).replace(/[^A-Za-z0-9-]/g, '-'), type: 'learning', content: 'mine now' }])),
  'oracle_trace, asked as its own trace was and dated before it': async (name) => {
    await within(space, () => createTrace({ query: 'the question of the owner', foundLearnings: [name], createdAt: 1 }));
    await within(space, () => handleTrace({ query: 'the question of the owner', foundLearnings: [name] } as never));
  },
  'oracle_handoff': (name) => within(space, () => handleHandoff(toolContext(), { content: 'mine now', slug: name } as never)),
  'oracle_research_note': (name) => within(space, () => handleOracleResearchNote(toolContext(), { title: name, recommendation: 'mine now' })),
  'the remember tool of a tier': (name) => within(space, () => handleTierTool(toolContext(), 'remember', { text: 'mine now', said_by: 'ann', source_file: name } as never)),
  'a trace, then its distill': async (name) => { await within(space, async () => {
    const { traceId } = createTrace({ query: 'q', foundLearnings: [name] });
    await call('POST', `/api/traces/${traceId}/distill`, { awakening: `about ${name}`, promoteToLearning: true }, who);
  }); },
  'oracle_tier_move': (name) => within(space, () => handleTierMove({ source_file: name, tier: 'archive' })),
  'oracle_supersede': (_name, id) => within(space, async () => { const mine = await own(space); await handleSupersede(toolContext(), { oldId: id ?? 'none', newId: mine } as never); }),
  'arra-cli import': (name) => quiet(() => importVaultDocuments({ db: dbMod.db } as never, parseVaultJsonExport(JSON.stringify({ format: 'json', version: 1, tables: { oracleDocuments: [
    { id: `import-${Date.now()}`, tenantId: space ?? 'default', type: 'learning', sourceFile: name, concepts: '[]', createdAt: 1, updatedAt: 1, indexedAt: 1, createdBy: 'oracle_learn' }] } })))),
});
const DOORS = doorsOf('relic');
/** These name a file by nothing but the row they bring, and only somebody with a shell runs them: with no row on the file they get in (last test), and on a disk that keeps the spellings
 * of a name apart (Linux) under another one: the list of closed notes takes them for one name on every disk. */
const SHELL = ['arra-cli import'];

interface Note { file: string; id?: string }
const last = (space: string) => sqlite.query('SELECT id, source_file AS file FROM oracle_documents WHERE tenant_id = ? ORDER BY rowid DESC LIMIT 1').get(space) as { id: string; file: string };
/** A run of a private space reads its own folder only; it has none below ψ/learn. */
const ground = (space: string) => (space === 'vesper' ? 'ψ/tenants/vesper' : 'ψ');
const byHand = (file: string) => { write(file, `# Caf\u00e9\n\nthe ${WORD} words\n\n## More\n\nand the ${WORD} rest of it, a line that is long enough\n`); return { file }; };
const STATES: Record<string, (space: string) => Promise<Note>> = {
  'learned by its tool': async (space) => { await learnIn(space, `Café ${WORD} words of ${space}`); return last(space); },
  'only indexed': async (space) => { byHand(`${ground(space)}/memory/learnings/2026-12-04_café-mole.md`); await reindex(space); return last(space); },
  'a file below ψ/learn, only indexed': async (space) => { const { file } = byHand('ψ/learn/acme/café/mole.md'); await runWithTenant(space, () => host.index!(path.join(repoRoot, file))); return last(space); },
  "its trace's file, which has no row": async (space) => { const { traceId } = runWithTenant(space, () => createTrace({ query: 'the question of the owner', foundLearnings: [`the ${WORD} finding`] }));
    return { file: (JSON.parse((sqlite.query('SELECT found_learnings AS f FROM trace_log WHERE trace_id = ?').get(traceId) as { f: string }).f) as string[])[0]! }; },
};
/** The same file in other words. Which of them open it is up to the disk. */
const NAMES: Record<string, (file: string) => string> = {
  'as it is': (file) => file, 'in capitals': (file) => file.replace(/[^/]+$/, (name) => name.toUpperCase().replace('.MD', '.md')), 'accents apart': (file) => file.normalize('NFD'),
  'a capital psi': (file) => file.replace('ψ/', 'Ψ/'), './ and //': (file) => `./${file.replace('/', '//')}`, 'over ../': (file) => file.replace(/([^/]+)$/, 'aside/../$1'), 'out of her own folder': (file) => `ψ/tenants/relic/../../${file.slice(2)}`,
  'a hard link': (file) => { const to = file.replace(/[^/]+$/, 'second-name.md'); fs.linkSync(path.join(repoRoot, file), path.join(repoRoot, to)); return to; },
  'a linked folder': (file) => { const to = 'ψ/memory/other-door'; fs.mkdirSync(path.join(repoRoot, 'ψ/memory'), { recursive: true }); fs.symlinkSync(path.join(repoRoot, path.dirname(file)), path.join(repoRoot, to)); return `${to}/${path.basename(file)}`; },
};
const real = (file: string) => { try { const { dev, ino } = fs.statSync(path.resolve(repoRoot, file)); return `${dev}:${ino}`; } catch { return file; } };
const relicRowsOn = (file: string) => (sqlite.query("SELECT source_file AS f FROM oracle_documents WHERE tenant_id = 'relic'").all() as Array<{ f: string }>).filter(({ f }) => real(f) === real(file)).map(({ f }) => f);
const rowsOf = (space: string) => sqlite.query('SELECT * FROM oracle_documents WHERE tenant_id = ? ORDER BY id').all(space);
const seenBy = async (space: string, { file, id }: Note) => { refreshClosed(sqlite, repoRoot); return shownTo(space, file, id ? [id] : [], WORD); };

for (const [state, make] of Object.entries(STATES)) for (const space of ['default', 'cedar', ...(state.includes('ψ/learn') ? [] : ['vesper'])]) for (const [how, spell] of Object.entries(NAMES)) test(`a file of ${space}, ${state}, named ${how}: no way takes it`, async () => {
  if (space === 'vesper') process.env.ORACLE_PRIVATE_SPACES = 'relic,vesper';
  const note = await make(space), noRow = note.id === undefined, name = spell(note.file), before = [await seenBy(space, note), rowsOf(space), fs.readFileSync(path.join(repoRoot, note.file), 'utf-8')];
  expect(before[0]).toContain('GET /api/file');
  if (!noRow) for (const way of ['oracle_read by path', 'read by id', 'search', 'list']) expect(before[0]).toContain(way);
  for (const [door, go] of Object.entries(DOORS)) {
    if (SHELL.includes(door) && ((noRow && space !== 'vesper') || real(name) !== real(note.file))) continue;
    await go(name, note.id);
    expect([door, relicRowsOn(note.file)]).toEqual([door, []]);
    expect([door, await seenBy(space, note), rowsOf(space), fs.readFileSync(path.join(repoRoot, note.file), 'utf-8')]).toEqual([door, ...before]);
  }
  const { named, unproved } = plan();
  expect([named, unproved]).toEqual([[], []]);
  await reindex(space); // and the owner's next run, with a section more
  if (state === 'only indexed') { fs.appendFileSync(path.join(repoRoot, note.file), `\n## Later\n\na ${WORD} section more, written after all that\n`); await reindex(space); }
  expect(await seenBy(space, note)).toEqual(expect.arrayContaining((before[0] as string[]).filter((way) => way !== 'oracle_verify'))); // verify names what a run has yet to read
  if (space === 'default') expect(await READERS['GET /api/file']!(undefined, note.file)).toContain(WORD);
  if (space === 'vesper') for (const who of ['relic', undefined, 'default']) expect([who, await shownTo(who, name, noRow ? [] : [note.id!], WORD)]).toEqual([who, []]); // nor does naming it let her read it
}, 60_000);

// The one word among the notes that can open something: only the server writes it, and only where there is none (src/indexer/private-since.ts).
for (const space of ['relic', 'cedar', 'default', undefined]) test(`the time beside the notes: no way of ${space ?? 'nobody'} makes that file, none changes it`, async () => {
  const FILE = 'ψ/tenants/.private-since', at = path.join(repoRoot, FILE), LINE = '2026-12-01T10:00:00.000Z\n';
  const is = () => { try { const { ino, mtimeMs, nlink } = fs.statSync(at); return [fs.readFileSync(at, 'utf-8'), ino, mtimeMs, nlink]; } catch { return null; } };
  const names = [FILE, 'ψ/memory/learnings/../../tenants/.private-since', 'ψ/tenants/relic/../.private-since', '../../tenants/.private-since'], doors = doorsOf(space);
  const rowsOnIt = () => (sqlite.query("SELECT id, source_file AS f FROM oracle_documents WHERE source_file LIKE '%private-since%'").all() as Array<{ id: string; f: string }>);
  for (const there of [false, true]) {
    if (there) write(FILE, LINE);
    const before = is();
    for (const name of names) for (const [door, go] of Object.entries({ ...doors, 'a mark or a tier on a row that names it': async () => { for (const { id, f } of rowsOnIt()) { await doors.oracle_supersede!(f, id); await doors.oracle_tier_move!(f); } }, 'an index run': () => reindex(space) })) {
      await go(name);
      if (there) { expect([door, name, is()]).toEqual([door, name, before]); continue; }
      expect([door, name, is()?.[0] ?? LINE]).toEqual([door, name, expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z\n$/)]); // the server's own, with its own time, once somebody has read or run
      if (is()) { expect(Date.parse(String(is()![0]).trim())).toBeGreaterThan(Date.now() - 60_000); fs.unlinkSync(at); }
    }
  }
}, 60_000);

test('a file with no row, no trace: a row a shell brings closes it to everybody, and it is counted. Nothing tells who wrote it', async () => {
  const { file } = byHand('ψ/memory/learnings/2026-12-04_mole.md');
  await DOORS['arra-cli import']!(file);
  refreshClosed(sqlite, repoRoot);
  await reindex();
  expect(await shownTo('default', file, [], WORD)).toEqual([]);
  expect(plan().left).toEqual([file]);
});

test('what a private trace lists of others stays in the trace, as files it found', () => {
  const text = 'a finding of her own', { traceId } = runWithTenant('relic', () => createTrace({ query: 'q', foundLearnings: ['ψ/memory/learnings/2026-12-04_trace-x.md', 'ψ/tenants/relic/../../memory/y.md', 'ψ/tenants/relic/memory/mine.md', text] }));
  const row = sqlite.query('SELECT found_files AS files, found_learnings AS learnings, file_count AS n FROM trace_log WHERE trace_id = ?').get(traceId) as { files: string; learnings: string; n: number };
  expect([JSON.parse(row.files), JSON.parse(row.learnings), row.n]).toEqual([[{ path: 'ψ/memory/learnings/2026-12-04_trace-x.md', type: 'learning', matchReason: 'named as a learning' }, { path: 'ψ/tenants/relic/../../memory/y.md', type: 'learning', matchReason: 'named as a learning' }],
    ['ψ/tenants/relic/memory/mine.md', expect.stringMatching(/^ψ\/tenants\/relic\/memory\/learnings\/.*_[0-9a-f]{8}\.md$/)], 4]);
});

test('the id in the head of a file somebody else has in his index is not to be had: the sections of it would look like parts of her note', async () => {
  const file = 'ψ/memory/learnings/2026-12-04_plan.md', ids = ['plan-nine', 'learning_soon-to-come', '2026-12-04_plan'];
  write(file, `---\narra_id: plan-nine\n---\n\n# Plan\n\nthe ${WORD} plan\n\n## One\n\nfirst\n`);
  await reindex();
  expect((rowsOf('default') as Array<{ id: string }>).map(({ id }) => id)).toEqual(['plan-nine_0', 'plan-nine_1']);
  for (const id of ids) {
    expect([id, (await call('POST', '/api/learn', { pattern: 'mine now', id }, relic)).status, (await call('POST', '/api/doc', { type: 'learning', content: 'mine now', id }, relic)).status]).toEqual([id, 409, 409]);
    await expect(runWithTenant('relic', () => host.learn!({ pattern: 'mine now', id }))).rejects.toThrow('already exists');
  }
  expect(rowsOf('relic')).toEqual([]);
  expect((await call('POST', '/api/learn', { pattern: 'mine now', id: 'plan-ten' }, relic)).status).toBe(200); // an id nothing speaks against
  expect((await call('POST', '/api/doc', { type: 'learning', content: 'no id named' }, relic)).status).toBe(200);
});

test('a trace that wrote a file for the default space is not handed to a private one', async () => {
  const { traceId } = createTrace({ query: 'a session', queryType: 'session', sessionId: 's1', foundLearnings: [`the ${WORD} finding`] }), { traceId: other } = createTrace({ query: 'a session', queryType: 'session', sessionId: 's2' });
  expect(adoptSessionTraces('plugin:x', 'relic', [{ sessionId: 's1', query: 'a session' }, { sessionId: 's2', query: 'a session' }], { writtenBefore: Date.now() + 1 }))
    .toMatchObject({ refused: [{ sessionId: 's1', reason: 'linked' }], moved: { s2: other } });
  expect((sqlite.query('SELECT tenant_id AS t FROM trace_log WHERE trace_id = ?').get(traceId) as { t: string }).t).toBe('default');
});

test('an import that would close somebody\'s file leaves the row out and says so; a whole export into an empty database goes in whole', async () => {
  await learnIn('default', `${WORD} words`);
  const mine = last('default'), row = (id: string, tenantId: string) => ({ id, tenantId, type: 'learning', sourceFile: mine.file, concepts: '[]', createdAt: 1, updatedAt: 1, indexedAt: 1 });
  const load = (...rows: object[]) => importVaultDocuments({ db: dbMod.db } as never, parseVaultJsonExport(JSON.stringify({ format: 'json', version: 1, tables: { oracleDocuments: rows } })));
  expect([load(row('hers', 'relic')), load(row(mine.id, 'relic')), load(row(mine.id, 'default')), rowsOf('relic')]).toEqual([0, 0, 1, []]);
  clear();
  expect(load(row(mine.id, 'default'), row('hers', 'relic'))).toBe(2);
});
