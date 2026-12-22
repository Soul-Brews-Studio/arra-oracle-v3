// A wrong private-vector setting never stops the server (#3436): one line per listed space, with no id, path or URL in it.
import { expect, test } from 'bun:test';
import { validateEnv } from '@/config/validate.ts';
import { privateVectorWarnings } from '@/vector/private-vector-space.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const GOOD = {
  ORACLE_PRIVATE_SPACES: 'relic', ORACLE_TENANT_TOKENS: 'relic=made-up-token', ORACLE_PRIVATE_VECTOR_SPACES: 'relic',
  ORACLE_PRIVATE_EMBED_URL: 'http://127.0.0.1:11434', ORACLE_PRIVATE_EMBED_MODEL: 'embeddinggemma',
};

test('unset or right: no line', () => {
  expect(privateVectorWarnings({})).toEqual([]);
  expect(privateVectorWarnings(GOOD)).toEqual([]);
});

test('one line per entry that stays off, by its place in the list', () => {
  expect(privateVectorWarnings({ ...GOOD, ORACLE_PRIVATE_VECTOR_SPACES: 'relic,cedar,*' })).toEqual([
    'ORACLE_PRIVATE_VECTOR_SPACES entry 2 stays keyword-only: the space is not private.',
    'ORACLE_PRIVATE_VECTOR_SPACES entry 3 stays keyword-only: the space is not private.',
  ]);
});

test('the server starts, and its line names nothing', () => {
  const lines: string[] = [];
  const env = { ...GOOD, HOME: tempDir('private-home-'), ORACLE_DATA_DIR: tempDir('private-warn-'), ORACLE_PRIVATE_EMBED_URL: 'http://embed.test:11434' };
  const { warnings } = validateEnv({ env, warn: (line: string) => { lines.push(line); } });
  const mine = lines.filter((line) => line.includes('ORACLE_PRIVATE_VECTOR_SPACES'));
  expect(mine).toEqual(['[Config] ORACLE_PRIVATE_VECTOR_SPACES entry 1 stays keyword-only: the private embedder is not a loopback address.']);
  expect(warnings.join()).not.toMatch(/relic|embed\.test|made-up-token/);
});
