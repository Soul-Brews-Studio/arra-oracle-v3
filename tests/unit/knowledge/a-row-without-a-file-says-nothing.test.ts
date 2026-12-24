// Whose a file is may be told by the words of an old private note (src/indexer/note-words.ts). How old a note is says its row, so no caller may choose that:
// here every row a private space gets by another way than a tool that writes a file, dated as old as can be, with the words of somebody's file.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { headersOf, reindex } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, dbMod, plan, repoRoot, runWithTenant, write } from '@tests/_support/move-notes-kit.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { indexVaultFiles } from '@/arra/vault-index.ts';
import { refreshClosed } from '@/indexer/closed-notes.ts';
import { mineFolder } from '@/indexer/mine.ts';
import { createHostDocuments } from '@/plugins/sdk/documents.ts';

const { sqlite } = dbMod, { importVaultDocuments, parseVaultJsonExport } = await import('@/cli/commands/import.ts');
const host = createHostDocuments({ search: false, get: false, list: false, learn: false, supersede: false, index: false, put: true });
const relic = headersOf('relic'), WORD = 'thistledown', FILE = 'ψ/memory/learnings/2026-12-04_tide-table.md', DAY = 86_400_000;
const LONG = `# Tide table\n\n${Array.from({ length: 60 }, (_, i) => `Row ${i} of the ${WORD} tide table, a line that is long enough to be known again.`).join('\n')}\n`;
/** In one line it is one row, whole. */
const SHORT = `the ${WORD} tide table in one line, and the line is long enough to be known again\n`;
let TEXT = LONG;
/** Another folder of notes with the same file in it, as old as the clock can say. */
function elsewhere(): string {
  const dir = tempDir('arra-elsewhere-'), file = path.join(dir, FILE.replace('2026-12-04_tide-table', 'other-name'));
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, TEXT); fs.utimesSync(file, 1, 1);
  return dir;
}
const ROWS: Record<string, () => Promise<unknown>> = {
  'host.documents.put with a date of its own': () => runWithTenant('relic', () => host.put!([{ id: 'tides', type: 'learning', content: TEXT, createdAt: 1 }])) as Promise<unknown>,
  'arra mine': () => runWithTenant('relic', () => mineFolder({ dir: elsewhere(), dbPath: process.env.ORACLE_DB_PATH } as never)) as Promise<unknown>,
  'a hub sync': async () => indexVaultFiles(sqlite, 'alpha', [{ rel: 'ψ/memory/learnings/other-name.md', content: `---\nauthor: ann\n---\n\n${TEXT}` }], { tenantId: 'relic' }),
  'an index run of her own folder': async () => { write('ψ/tenants/relic/memory/learnings/2026-11-01_quote.md', TEXT); await reindex('relic'); },
  'POST /api/doc': async () => { await call('POST', '/api/doc', { type: 'learning', content: TEXT }, relic); },
  'arra-cli import, which brings no words': async () => importVaultDocuments({ db: dbMod.db } as never, parseVaultJsonExport(JSON.stringify({ format: 'json', version: 1, tables: { oracleDocuments: [
    { id: 'learning_old', tenantId: 'relic', type: 'learning', sourceFile: 'ψ/tenants/relic/memory/learnings/2020-01-01_old.md', concepts: '[]', createdAt: 1, updatedAt: 1, indexedAt: 1, createdBy: 'oracle_learn' }] } }))),
  'arra-cli import, and then PATCH /api/doc': async () => { await ROWS['arra-cli import, which brings no words']!(); expect((await call('PATCH', '/api/doc/learning_old', { content: TEXT }, relic)).status).toBe(200); },
};
beforeEach(() => { clear(); process.env.ORACLE_PRIVATE_SPACES = 'relic'; });

for (const [size, text] of [['a long text', LONG], ['one line', SHORT]] as const) for (const [way, go] of Object.entries(ROWS)) for (const known of ['since three days', 'nobody knows since when']) test(`${size} by ${way}, the private spaces have folders of their own ${known}: his file stays his`, async () => {
  TEXT = text;
  if (known === 'since three days') dbMod.setSetting('private_handoffs_before', String(Date.now() - 3 * DAY));
  await go();
  expect((sqlite.query("SELECT count(*) AS n FROM oracle_documents WHERE tenant_id = 'relic'").get() as { n: number }).n).toBeGreaterThan(0);
  write(FILE, TEXT);
  refreshClosed(sqlite, repoRoot);
  for (const who of ['default', undefined]) expect([who, await shownTo(who, FILE, [], WORD)]).toEqual([who, expect.arrayContaining(['oracle_read by path', 'GET /api/file'])]);
  await reindex();
  expect(await shownTo('default', FILE, [], WORD)).toEqual(expect.arrayContaining(['GET /api/file', 'search', 'list']));
  expect(plan().left).toEqual([]);
});

test('what the default space has of a hub or a mined folder stays, also when a private note quotes it afterwards', async () => {
  TEXT = LONG;
  dbMod.setSetting('private_handoffs_before', String(Date.now() - 3 * DAY));
  write('ψ/memory/learnings/2026-12-01_other.md', '# Other\n\na note of the default space, long enough to be one\n');
  const signed = `---\nauthor: ann\n---\n\n${TEXT}`, files = [{ rel: 'memory/one.md', content: signed }], dir = elsewhere(), rows = () => sqlite.query("SELECT id FROM oracle_documents WHERE tenant_id = 'default' ORDER BY id").all();
  const read = async () => { indexVaultFiles(sqlite, 'alpha', files); await mineFolder({ dir, dbPath: process.env.ORACLE_DB_PATH } as never); await reindex(); };
  await read();
  const before = rows(); // the note, the hub's file, and the mined one in chunks
  expect(before.length).toBeGreaterThan(2);
  expect((await call('POST', '/api/learn', { pattern: TEXT }, relic)).status).toBe(200);
  await read();
  expect(rows()).toEqual(before);
  files.push({ rel: 'memory/two.md', content: signed }); // and one that comes after the quote
  await read();
  expect([rows().length, (await shownTo('default', 'none.md', [], WORD)).includes('search'), plan().alike, plan().stale]).toEqual([before.length + 1, true, [], []]);
});
