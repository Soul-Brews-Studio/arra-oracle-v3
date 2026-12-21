import { afterAll, beforeAll, expect, test } from 'bun:test';
import { LONG, openSupEnv, type SupEnv } from './_env.ts';

let env: SupEnv;
beforeAll(async () => { env = await openSupEnv(); });
afterAll(() => env.close());
void LONG;

test('a cycle, a self-supersede and two documents superseding one id are refused before any write', async () => {
  await expect(env.put([{ id: 'a', type: 'memory', content: 'a', supersedes: 'b' }, { id: 'b', type: 'memory', content: 'b', supersedes: 'a' }])).rejects.toThrow('cycle');
  await expect(env.put([{ id: 'a', type: 'memory', content: 'a', supersedes: 'a' }])).rejects.toThrow('cannot supersede itself');
  await expect(env.put([{ id: 'a', type: 'memory', content: 'a', supersedes: 'x' }, { id: 'b', type: 'memory', content: 'b', supersedes: 'x' }])).rejects.toThrow('two documents');
  await expect(env.put([{ id: 'a', type: 'memory', content: 'a', supersedes: 'bad id!' }])).rejects.toThrow('supersedes must match');
  await expect(env.put([{ id: 'a', type: 'memory', content: 'a', supersedes: 'x', supersedeReason: 'r'.repeat(501) }])).rejects.toThrow('supersedeReason');
  expect(env.count("SELECT COUNT(*) AS n FROM oracle_documents WHERE source_file LIKE 'plugin/%'")).toBe(0);
});
