// A line of the search log keeps the ids a search returned, and an id is made of the words of its note. Builds before #3385 let a search read every space, and
// filed the line under the caller's: so a line of one space can name a note of a private one. Its own row is no closed note, it is just not for anybody else.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { setEnv } from '@tests/_support/env-undo.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { headersOf } from '@tests/_support/space-notes-kit.ts';
import { clear, dbMod, own, seed } from '@tests/_support/move-notes-kit.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';

const { sqlite } = dbMod, HERS = 'learning_2026-12-01_quillmark', VESPERS = 'learning_2026-12-02_lantern', OPEN = 'learning_2026-12-03_harbor', CEDARS = 'learning_2026-12-04_mossgate';
const OF_HERS = [HERS, `${HERS}__chunk_2`, `${HERS}:entity:tide-table`, `${HERS}__chunk_2:entity:tide-table`], STRANGE = `${HERS}${'__chunk_1'.repeat(17)}`;
const EVERYBODYS = [OPEN, `${OPEN}__chunk_1`, CEDARS, 'learning_2026-11-01_gone'];
const LINE = [...OF_HERS, OPEN, VESPERS, `${OPEN}__chunk_1`, STRANGE, CEDARS, 'learning_2026-11-01_gone'];
let undo = () => {};

beforeEach(() => {
  clear(); undo = setEnv({ ORACLE_PRIVATE_SPACES: 'relic,vesper' }); sqlite.exec('DELETE FROM search_log');
  for (const [id, space] of [[HERS, 'relic'], [VESPERS, 'vesper'], [OPEN, 'default'], [CEDARS, 'cedar']] as const) { seed({ id, sourceFile: `ψ/tenants/${space}/memory/learnings/${id}.md`, createdBy: 'oracle_learn', content: `the words of ${id}` }); own(id, space); }
  const add = sqlite.prepare("INSERT INTO search_log (query, tenant_id, type, mode, results_count, created_at, results) VALUES (?, ?, 'all', 'fts', ?, ?, ?)");
  for (const space of ['default', 'cedar', 'relic', 'vesper']) for (const [n, ids] of [LINE, [OPEN], [], null].entries()) add.run(`${space} ${n}`, space, ids?.length ?? 0, Date.now() + n, ids && JSON.stringify(ids.map((id, i) => ({ id, type: 'learning', score: i / 100 }))));
  refreshClosed(sqlite);
});
afterEach(() => undo());

for (const who of [undefined, 'default', 'cedar', 'vesper', 'relic'] as const) test(`${who ?? 'nobody'}: no line names a note of another private space, and the rest of the line is there`, async () => {
  expect([...closedAmong(sqlite, LINE)]).toEqual([]); // no copy, nothing in doubt: the list of closed notes does not know them
  const { status, body } = await call('GET', '/api/logs', undefined, who ? headersOf(who) : {}), space = who ?? 'default';
  const lines = Object.fromEntries((body.logs as Array<{ query: string; results: string | null }>).map(({ query, results }) => [query, results && (JSON.parse(results) as Array<{ id: string; type: string; score: number }>)]));
  const kept = LINE.filter((id) => EVERYBODYS.includes(id) || (space === 'relic' && OF_HERS.includes(id)) || (space === 'vesper' && id === VESPERS));
  expect([status, Object.keys(lines).sort()]).toEqual([200, [0, 1, 2, 3].map((n) => `${space} ${n}`)]);
  expect(lines[`${space} 0`]).toEqual(kept.map((id) => ({ id, type: 'learning', score: LINE.indexOf(id) / 100 })));
  expect([lines[`${space} 1`], lines[`${space} 2`], lines[`${space} 3`]]).toEqual([[{ id: OPEN, type: 'learning', score: 0 }], [], null]);
});

test('without a private space every line is as it was stored', async () => {
  process.env.ORACLE_PRIVATE_SPACES = '';
  const { body } = await call('GET', '/api/logs');
  expect(JSON.parse(body.logs.find(({ query }: { query: string }) => query === 'default 0').results).map(({ id }: { id: string }) => id)).toEqual(LINE);
});
