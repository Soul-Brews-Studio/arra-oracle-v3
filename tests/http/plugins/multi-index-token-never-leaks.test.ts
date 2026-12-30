/** The token string appears nowhere it could be read back: the API answer, the cache file, warnings (also on failure), or the indexes file. */
import { afterAll, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { indexCachePath } from '@/catalog/available.ts';
import { indexOf, multiIndexEnv, plug } from './multi-index-fixture.ts';

const env = multiIndexEnv();
const TOKEN = 'tok-leak-check-5d0e8b14';
const good = env.serve(indexOf(plug('secret-tool')));
// A hostile index that echoes the Authorization header into its error body and its redirect target.
const echo = env.serve(null, (req) => new Response(`bad credentials ${req.headers.get('authorization')}`, { status: 401 }));
process.env.ARRA_PLUGIN_INDEX_TOKEN_LEAK = TOKEN;
afterAll(() => { delete process.env.ARRA_PLUGIN_INDEX_TOKEN_LEAK; env.restore(); });

test('a good private fetch: answer, cache and indexes file are free of the token', async () => {
  env.writeIndexes({ indexes: [{ name: 'priv', url: good.url, tokenEnv: 'ARRA_PLUGIN_INDEX_TOKEN_LEAK' }], includeDefault: false });
  const { json } = await env.get();
  expect(json.plugins).toHaveLength(1);
  expect(JSON.stringify(json)).not.toContain(TOKEN);
  expect(readFileSync(indexCachePath(), 'utf8')).not.toContain(TOKEN);
  expect(readFileSync(join(env.dataDir, 'plugin-indexes.json'), 'utf8')).not.toContain(TOKEN);
  expect(JSON.stringify(json.indexes)).not.toContain('tokenEnv');
});

test('a failing private fetch: the warnings do not carry the token either', async () => {
  env.fresh();
  env.writeIndexes({ indexes: [{ name: 'priv', url: `${echo.url}?access_token=${TOKEN}`, tokenEnv: 'ARRA_PLUGIN_INDEX_TOKEN_LEAK' }], includeDefault: false });
  const { json } = await env.get();
  expect(echo.hits.auth).toEqual([`Bearer ${TOKEN}`]);
  expect(json.warnings[0]).toContain('HTTP 401');
  expect(JSON.stringify(json)).not.toContain(TOKEN);
});
