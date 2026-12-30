// Two spaces never share a folder and none leaves private-vectors (#3436): an id that would need rewriting is refused.
import { expect, test } from 'bun:test';
import path from 'node:path';
import { privateVectorSpace } from '@/vector/private-vector-space.ts';

const env = (id: string) => ({
  ORACLE_DATA_DIR: '/made-up/data', ORACLE_PRIVATE_SPACES: id, ORACLE_TENANT_TOKENS: JSON.stringify({ [id]: 't' }), ORACLE_PRIVATE_VECTOR_SPACES: id,
  ORACLE_PRIVATE_EMBED_URL: 'http://127.0.0.1:11434', ORACLE_PRIVATE_EMBED_MODEL: 'embeddinggemma',
});

test.each(['a.b', 'a:b', 'a..b', 'a.', `a${'b'.repeat(64)}`])('a valid space id that is no folder name: %s', (id) => {
  expect(privateVectorSpace(id, env(id))).toEqual({ on: false, reason: 'the space id cannot be a folder name' });
});

test.each(['..', '.', '../relic', '/etc', 'a/b', 'a\\b', '-a', '_a', 'a b', 'a\0b', 'é'])('not a space id at all: %s', (id) => {
  expect(privateVectorSpace(id, env(id)).on).toBe(false);
});

test('ids that differ get different folders right under the root; a different case is the same space', () => {
  const dirs = ['relic', 'relic-1', 'relic_1', '1'].map((id) => { const rule = privateVectorSpace(id, env(id)); return rule.on ? rule.space.dir : ''; });
  expect(new Set(dirs).size).toBe(4);
  for (const dir of dirs) expect(path.dirname(dir)).toBe(path.join('/made-up/data', 'private-vectors'));
  expect(privateVectorSpace('RELIC', env('Relic'))).toEqual(privateVectorSpace('relic', env('relic')));
});
