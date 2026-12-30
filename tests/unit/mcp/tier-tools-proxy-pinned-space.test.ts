// A proxy pinned to a named space asks for the tier list as that space (#3432); without it a protected server refuses the read.
import { afterAll, expect, test } from 'bun:test';
import { defaultTiers, restoreEnv } from '@tests/_support/tier-tool-kit.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tierMcpTools } from '@/mcp/tier-tools.ts';

const restoreSpace = setEnv({ ORACLE_TENANT_ID: 'blue', ORACLE_TENANT_TOKEN: ['blue', 'space'].join('-') });
const asked: Array<string | null> = [];
const owner = Bun.serve({
  port: 0, hostname: '127.0.0.1',
  fetch: (req) => {
    asked.push(req.headers.get('x-oracle-tenant'));
    return Response.json({ tiers: defaultTiers().map((t) => (t.key === 'retro' ? { ...t, tool: { verb: 'recall_week', description: 'Keep a week.' } } : t)) });
  },
});
afterAll(() => { owner.stop(true); restoreSpace(); restoreEnv(); });

test('the list request names the pinned space and the server\'s own tools are listed', async () => {
  const names = (await tierMcpTools(`http://127.0.0.1:${owner.port}`, [])).map((t) => t.name);
  expect(asked).toEqual(['blue']);
  expect(names).toContain('oracle_recall_week');
});
