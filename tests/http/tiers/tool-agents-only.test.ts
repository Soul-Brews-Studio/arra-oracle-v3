// POST /api/tiers/tool/:verb follows the tier's agents_only switch (#3432), as POST /api/learn does.
import { afterAll, expect, test } from 'bun:test';
import { httpApp, noteFiles, restoreEnv, saveTierList } from '@tests/_support/tier-tool-kit.ts';

afterAll(restoreEnv);
const handler = await httpApp();
const post = (headers: Record<string, string> = {}) => handler(new Request('http://local/api/tiers/tool/remember', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ text: 'the kowari is rare', said_by: 'ann' }) }));

test('agents-only memory: a person is refused with 403, an agent saves', async () => {
  saveTierList((tiers) => tiers.map((t) => (t.key === 'memory' ? { ...t, agents_only: true } : t)));
  expect((await post()).status).toBe(403);
  expect(noteFiles()).toHaveLength(0);
  expect((await post({ 'x-arra-client': 'mcp' })).status).toBe(200);
});
