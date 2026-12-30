// A private space gets its own vector store only when every rule holds (#3436). Each case breaks one rule.
import { expect, test } from 'bun:test';
import path from 'node:path';
import { privateVectorSpace } from '@/vector/private-vector-space.ts';

const ON = {
  ORACLE_DATA_DIR: '/made-up/data', ORACLE_PRIVATE_SPACES: 'relic', ORACLE_TENANT_TOKENS: 'relic=t1,cedar=t2,*=t3',
  ORACLE_PRIVATE_VECTOR_SPACES: 'relic', ORACLE_PRIVATE_EMBED_URL: 'http://127.0.0.1:11434', ORACLE_PRIVATE_EMBED_MODEL: 'embeddinggemma',
};

test('on: the folder is <data dir>/private-vectors/<space>', () => {
  const root = path.join('/made-up/data', 'private-vectors');
  expect(privateVectorSpace('relic', ON)).toEqual({ on: true, space: { id: 'relic', dir: path.join(root, 'relic'), embedUrl: 'http://127.0.0.1:11434', embedModel: 'embeddinggemma' } });
  expect(privateVectorSpace(' RELIC ', ON)).toEqual(privateVectorSpace('relic', ON));
});

const cases: Array<[string, Record<string, string | undefined>, string]> = [
  ['the switch is unset', { ORACLE_PRIVATE_VECTOR_SPACES: undefined }, 'not switched on'],
  ['the switch is blank', { ORACLE_PRIVATE_VECTOR_SPACES: ' , ' }, 'not switched on'],
  ['the switch says *', { ORACLE_PRIVATE_VECTOR_SPACES: '*' }, 'not switched on'],
  ['another space is switched on', { ORACLE_PRIVATE_VECTOR_SPACES: 'cedar' }, 'not switched on'],
  ['the space is not private', { ORACLE_PRIVATE_SPACES: undefined }, 'not private'],
  ['only the * token covers it', { ORACLE_TENANT_TOKENS: '*=t3' }, 'no token of its own'],
  ['no tokens', { ORACLE_TENANT_TOKENS: undefined }, 'no token of its own'],
  ['the token list is broken', { ORACLE_TENANT_TOKENS: '{nope' }, 'no token of its own'],
  ['HTTP_PROXY is set', { HTTP_PROXY: 'http://proxy.test:1' }, 'proxy'],
  ['https_proxy is set', { https_proxy: 'http://proxy.test:1' }, 'proxy'],
  ['All_Proxy is set', { All_Proxy: 'http://proxy.test:1' }, 'proxy'],
  ['a proxy is set and NO_PROXY exempts the address', { HTTP_PROXY: 'http://proxy.test:1', NO_PROXY: '127.0.0.1' }, 'proxy'],
  ['Bun prints every fetch', { BUN_CONFIG_VERBOSE_FETCH: 'curl' }, 'verbose fetch logging'],
  ['no embedder', { ORACLE_PRIVATE_EMBED_URL: undefined }, 'not a loopback'],
  ['the embedder is another machine', { ORACLE_PRIVATE_EMBED_URL: 'http://embed.test:11434' }, 'not a loopback'],
  ['no model', { ORACLE_PRIVATE_EMBED_MODEL: ' ' }, 'no model'],
  ['a cloud model', { ORACLE_PRIVATE_EMBED_MODEL: 'embed:cloud' }, 'does not run on this machine'],
  ['a cloud model with a size', { ORACLE_PRIVATE_EMBED_MODEL: 'embed:120b-Cloud' }, 'does not run on this machine'],
];
test.each(cases)('off: %s', (_name, change, reason) => {
  const rule = privateVectorSpace('relic', { ...ON, ...change });
  expect(rule.on).toBe(false);
  if (!rule.on) expect(rule.reason).toContain(reason);
});

test('default and * are never on', () => {
  for (const id of ['default', '*', '']) {
    expect(privateVectorSpace(id, { ...ON, ORACLE_PRIVATE_SPACES: id, ORACLE_PRIVATE_VECTOR_SPACES: id, ORACLE_TENANT_TOKENS: 'default=t,*=t' }).on).toBe(false);
  }
});

test('an empty proxy variable is not a proxy', () => {
  expect(privateVectorSpace('relic', { ...ON, HTTP_PROXY: '' }).on).toBe(true);
});
