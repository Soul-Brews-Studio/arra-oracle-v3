// A hand-edited list may hold an unserved tool with the same verb higher up (#3432): agents_only is read from the tier that saves.
import { afterAll, expect, test } from 'bun:test';
import { httpApp, noteFiles, restoreEnv, saveTierList } from '@tests/_support/tier-tool-kit.ts';

afterAll(restoreEnv);
const handler = await httpApp();

test('a person is still refused', async () => {
  saveTierList((tiers) => tiers.map((t) => {
    if (t.key === 'resonance') return { ...t, tool: { verb: 'remember', description: '' } };
    return t.key === 'memory' ? { ...t, agents_only: true } : t;
  }));
  const res = await handler(new Request('http://local/api/tiers/tool/remember', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'the kowari is rare', said_by: 'ann' }) }));
  expect(res.status).toBe(403);
  expect(noteFiles()).toHaveLength(0);
});
