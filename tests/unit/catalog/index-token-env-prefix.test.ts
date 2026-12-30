// An index's tokenEnv is sent as a Bearer to the index's host, so it names a variable made for that and no other: judged when it is saved and when the index is asked.
import { afterAll, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkNewIndex } from '@/catalog/index-config.ts';
import { forgetIndexMemo } from '@/catalog/index-load.ts';
import { listIndexes } from '@/catalog/index-list.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const body = (tokenEnv: string) => ({ name: 'zz', url: 'https://example.invalid/index.json', tokenEnv });
const OTHERS = ['ORACLE_MCP_HTTP_TOKEN', 'ARRA_API_KEY', 'ORACLE_TENANT_TOKENS', 'GITHUB_TOKEN', 'ZZ_LLM_KEY', 'ARRA_PLUGIN_INDEX_TOKEN', 'ARRA_PLUGIN_INDEX_TOKEN_', 'arra_plugin_index_token_zz', 'ZZ_ARRA_PLUGIN_INDEX_TOKEN_ZZ', 'ARRA_PLUGIN_INDEX_TOKEN_ZZ\n'];

for (const name of OTHERS) test(`${JSON.stringify(name)} is refused, and the answer names the prefix`, () => {
  expect(checkNewIndex(body(name))).toMatchObject({ ok: false, status: 400, error: expect.stringContaining('ARRA_PLUGIN_INDEX_TOKEN_<NAME>') });
});

test('a variable made for an index is taken', () => {
  expect(checkNewIndex(body('ARRA_PLUGIN_INDEX_TOKEN_FLEET')).ok).toBe(true);
});

test('an index in the file with another name is asked without a token and the list says so; one with the prefix sends its value', async () => {
  const seen: Array<string | null> = [];
  const host = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (request) => { seen.push(request.headers.get('authorization')); return Response.json({ version: 1, plugins: [] }); } });
  const dir = tempDir('zz-token-env-');
  const undo = setEnv({ ORACLE_DATA_DIR: dir, ORACLE_PLUGIN_INDEX: undefined, ZZ_OTHER_TOKEN: 'made-up-other', ARRA_PLUGIN_INDEX_TOKEN_ZZ: 'made-up-own' });
  afterAll(async () => { undo(); await host.stop(true); });
  const save = (path: string, tokenEnv: string) => { writeFileSync(join(dir, 'plugin-indexes.json'), JSON.stringify({ indexes: [{ name: 'zz', url: `http://127.0.0.1:${host.port}/${path}.json`, tokenEnv }], includeDefault: false })); forgetIndexMemo(); };
  save('other', 'ZZ_OTHER_TOKEN');
  const { warnings } = await listIndexes();
  expect([seen, warnings]).toEqual([[null], [expect.stringMatching(/"zz" is fetched without a token: its tokenEnv is not a variable named ARRA_PLUGIN_INDEX_TOKEN_<NAME>/)]]);
  save('own', 'ARRA_PLUGIN_INDEX_TOKEN_ZZ');
  expect((await listIndexes()).warnings).toEqual([]);
  expect(seen).toEqual([null, 'Bearer made-up-own']);
});
