// Before a caller gives a private note other words the server keeps a hash of the first ones, one settings row for each such note
// (src/indexer/note-words.ts). It speaks of a private note: no answer, export or line of the log carries it, whoever asks, and no save of a setting reaches it.
// The same holds for the hash of a note of an open space that a caller changed: it keeps that note open, so nobody may write one by hand. And for the list of the notes that the runs of a
// folder read for other projects (src/indexer/read-here.ts): its key names a space and a folder of the server, and a row on it goes when its page is gone.
import { afterAll, expect, spyOn, test } from 'bun:test';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { BY_ID, LISTS } from '@tests/_support/closed-notes-doors.ts';
import { asSpace, bearer, mount, secret } from '@tests/_support/space-create-kit.ts';
import { removeDocuments } from '@/indexer/remove-documents.ts';

const master = secret('master'), token = secret('vault'), ID = 'learning_2026-11-01_moss', KEY = `private_first_words:${ID}`, HEATH = 'learning_2026-12-01_heath', CHANGED = `private_changed_row:${HEATH}`, READ = 'index_read_here:vault-a:/made/up/folder';
const said: string[] = [], spies = (['log', 'warn', 'error'] as const).map((kind) => spyOn(console, kind).mockImplementation((...words: unknown[]) => { said.push(words.join(' ')); }));
afterAll(() => { for (const spy of spies) spy.mockRestore(); });
const server = await mount({ ORACLE_MCP_HTTP_TOKEN: master, ORACLE_PRIVATE_SPACES: 'vault-a', ORACLE_TENANT_TOKENS: `vault-a=${token}`, GHQ_ROOT: tempDir('words-ghq-'), ORACLE_DATA_DIR: tempDir('words-data-') });
server.addSpaceRow('vault-a');
const { sqlite } = server.dbMod;
sqlite.query("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by, tier) VALUES (?, 'vault-a', 'learning', 'ψ/tenants/vault-a/memory/learnings/2026-11-01_moss.md', '[]', 1000, 1000, 1000, 'oracle_learn', 'learning')").run(ID);
sqlite.query("INSERT INTO oracle_fts (id, content, concepts) VALUES (?, 'the first words of the mossgate, made up and long enough', '')").run(ID);
sqlite.query("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by, tier) VALUES (?, 'default', 'learning', 'ψ/memory/learnings/2026-12-01_heath.md', '[]', 1000, 1000, 1000, 'indexer', 'learning')").run(HEATH);
sqlite.query("INSERT INTO settings (key, value, updated_at) VALUES (?, '[\"1qk0madeup9x\"]', 1000)").run(READ);
const kept = (key = KEY) => sqlite.query('SELECT key, value, updated_at AS at FROM settings WHERE key = ?').get(key) as { key: string; value: string; at: number } | null;
const own = asSpace('vault-a', token), put = (content: string) => server.ask('PATCH', `/api/v1/doc/${ID}`, own, { content });
const WHO: Record<string, Record<string, string>> = { nobody: {}, default: asSpace('default'), everybody: asSpace('*'), 'the private space': own, 'the owner': bearer(master), 'the owner for the space': { ...bearer(master), ...own } };

test('other words over HTTP keep it once; no save of a setting and no second change reaches it', async () => {
  expect((await put('other words')).status).toBe(200);
  expect((await server.ask('PUT', `/api/v1/learn/${HEATH}`, {}, { pattern: 'the words of whoever asks' })).status).toBe(200);
  const first = kept()!, changed = kept(CHANGED)!, read = kept(READ)!;
  expect([JSON.parse(first.value).length, changed.value.length > 8]).toEqual([2, true]);
  expect((await put('and others again')).status).toBe(200);
  const bodies = [KEY, CHANGED, READ].flatMap((key) => [{ [key]: 'null' }, { key, value: 'null' }, { settings: { [key]: 'null' } }, { locale: 'th', [key]: null }, { tools: { [key]: false }, disabled: [key] }]);
  for (const headers of Object.values(WHO)) for (const body of bodies) for (const [method, url] of [['POST', '/api/v1/settings/'], ['PUT', '/api/v1/settings/tools'], ['PATCH', `/api/v1/plugins/${encodeURIComponent(KEY)}/state`], ['PUT', '/api/v1/menu/nav'], ['PATCH', '/api/v1/vector/config']] as const) {
    await server.ask(method, url, headers, body);
    expect([method, url, kept(), kept(CHANGED), kept(READ)]).toEqual([method, url, first, changed, read]);
  }
});

const isDeleted = async () => { const before = kept()!.value; expect((await server.ask('DELETE', `/api/v1/learn/${ID}`, own)).status).toBe(200); expect(kept()!.value).toBe(before); };
for (const [when, act] of Object.entries({ 'of a note with other words': async () => {}, 'of a deleted one, which keeps it': isDeleted })) test(`no answer, export or line of the log carries the key or a hash ${when}`, async () => {
  await act();
  const marks = ['private_first_words', ...(JSON.parse(kept()!.value) as string[]), 'private_changed_row', kept(CHANGED)!.value, 'index_read_here', '/made/up/folder', '1qk0madeup9x'], carries = (text: string) => marks.filter((mark) => text.includes(mark));
  const urls = [...LISTS, ...BY_ID.map((url) => url.replace('ID', ID)), '/api/settings/', '/api/settings/tools', '/api/settings/system', '/api/plugins', '/api/menu/nav', '/api/export?format=json', '/api/export?format=markdown'];
  let answered = 0;
  for (const [who, headers] of Object.entries(WHO)) for (const url of urls) {
    const { status, text } = await Promise.race([server.ask('GET', url.replace(/^\/api\//, '/api/v1/'), headers), Bun.sleep(5000).then(() => ({ status: 0, text: 'a stream' }))]);
    if (status === 200) answered += 1;
    expect([who, url, carries(text)]).toEqual([who, url, []]);
  }
  expect(answered).toBeGreaterThan(150);
  const { buildVaultJsonExport } = await import('@/cli/commands/export-legacy.ts');
  expect([carries(JSON.stringify(buildVaultJsonExport(server.dbMod as never))), carries(said.join('\n'))]).toEqual([[], []]);
}, 60_000);

test('it goes when the note is taken out', () => {
  removeDocuments(server.dbMod as never, [ID, HEATH]);
  expect([kept(), kept(CHANGED)]).toEqual([null, null]);
});
