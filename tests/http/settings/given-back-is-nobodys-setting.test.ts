// The files a person gave back (settings row `private_given_back`) are a decision: no route, plugin or save of a setting writes it, and
// no answer carries it, whoever asks.
import { expect, test } from 'bun:test';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { asSpace, bearer, mount, secret } from '@tests/_support/space-create-kit.ts';

const master = secret('master'), token = secret('vault'), KEY = 'private_given_back', MARK = 'zz-given-back-marker';
const server = await mount({ ORACLE_MCP_HTTP_TOKEN: master, ORACLE_PRIVATE_SPACES: 'vault-a', ORACLE_TENANT_TOKENS: `vault-a=${token}`, GHQ_ROOT: tempDir('given-ghq-'), ORACLE_DATA_DIR: tempDir('given-data-') });
server.addSpaceRow('vault-a');
const { sqlite, setSetting } = server.dbMod, value = JSON.stringify([{ path: `/made/up/${MARK}.md`, at: 1, by: MARK }]);
sqlite.query('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, 5)').run(KEY, value);
const row = () => sqlite.query('SELECT value, updated_at AS at FROM settings WHERE key = ?').get(KEY), KEPT = { value, at: 5 };
const WHO: Record<string, Record<string, string>> = { nobody: {}, 'the private space': asSpace('vault-a', token), 'the owner': bearer(master), 'the owner for the space': { ...bearer(master), ...asSpace('vault-a', token) } };

test('no save of a setting reaches it', async () => {
  const bodies = [{ [KEY]: '[]' }, { key: KEY, value: '[]' }, { locale: 'th', [KEY]: null }, { settings: { [KEY]: '[]' } }, { tools: { [KEY]: false }, disabled: [KEY] }];
  for (const headers of Object.values(WHO)) for (const body of bodies) {
    for (const [method, url] of [['POST', '/api/v1/settings/'], ['PUT', '/api/v1/settings/tools'], ['PATCH', `/api/v1/plugins/${KEY}/state`], ['PUT', '/api/v1/menu/nav'], ['PATCH', '/api/v1/vector/config'], ['POST', `/api/v1/settings/tools/${KEY}/toggle`]] as const) {
      const answer = await server.ask(method, url, headers, body);
      expect([url, answer.text.includes(MARK), row()]).toEqual([url, false, KEPT]);
    }
  }
});

test('the shared writers refuse the key, a plugin\'s settings are its own, and its database handle cannot write there', async () => {
  const { setScopedSetting } = await import('@/db/scoped-settings.ts');
  const { runWithTenant } = await import('@/middleware/tenant.ts');
  const { createHostSettings } = await import('@/plugins/sdk/members.ts');
  const { createHostDb } = await import('@/plugins/sdk/db.ts');
  for (const next of ['[]', null]) {
    expect(() => setSetting(KEY, next)).toThrow('give-back');
    for (const space of ['default', 'vault-a']) expect(() => runWithTenant(space, () => setScopedSetting(KEY, next))).toThrow('give-back');
    createHostSettings('zz').set(KEY, next);
    for (const sql of [`UPDATE settings SET value = '[]' WHERE key = '${KEY}'`, `DELETE FROM settings WHERE key = '${KEY}'`, `INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('${KEY}', '[]', 1)`]) expect(() => createHostDb('zz', true).run(sql)).toThrow();
    expect(row()).toEqual(KEPT);
  }
});

test('only two files under src know how to write it: the command, and the guards that refuse', async () => {
  const users: string[] = [];
  for await (const file of new Bun.Glob('src/**/*.ts').scan(path.resolve(import.meta.dir, '../../..'))) {
    const text = await Bun.file(path.resolve(import.meta.dir, '../../..', file)).text();
    if (text.includes('GIVEN_BACK_KEY') || text.includes(KEY)) users.push(file);
  }
  expect(users.sort()).toEqual(['src/cli/notes/give-back.ts', 'src/db/index.ts', 'src/db/scoped-settings.ts', 'src/indexer/given-back.ts']);
});

test('no answer carries it', async () => {
  const { LISTS } = await import('@tests/_support/closed-notes-doors.ts');
  const urls = [...LISTS, '/api/settings', '/api/settings/tools', '/api/settings/system', '/api/health', '/api/v1/export?format=json', '/api/plugins', '/api/menu/nav'];
  for (const [who, headers] of Object.entries(WHO)) for (const url of urls) { const { text } = await server.ask('GET', url, headers); expect([who, url, text.includes(MARK), text.includes(KEY)]).toEqual([who, url, false, false]); }
  const { buildVaultJsonExport } = await import('@/cli/commands/export-legacy.ts');
  expect(JSON.stringify(buildVaultJsonExport(server.dbMod as never))).not.toContain(MARK);
  const { parseVaultJsonExport } = await import('@/cli/commands/import.ts');
  expect(parseVaultJsonExport(JSON.stringify({ format: 'json', version: 1, tables: { oracleDocuments: [], settings: [{ key: KEY, value: '[]' }] } }))).toEqual([]); // an import takes note rows only
});
