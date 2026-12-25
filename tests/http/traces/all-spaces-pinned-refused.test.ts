// A credential pinned to one space never reads the others, on the trace routes too (#3369).
import { afterEach, expect, test } from 'bun:test';
import { registerPeerToken, resetPeerTokens } from '@/mcp/peer-tokens.ts';
import { PINNED_REFUSAL } from '@/middleware/all-spaces.ts';
import { ask, EVERYTHING } from '@tests/_support/traces-kit.ts';

const PEER = 'q'.repeat(40);
afterEach(() => resetPeerTokens());

test('a pinned token asking for all spaces gets 403 on the trace list and detail', async () => {
  registerPeerToken('neo', PEER, Date.now() + 60_000);
  for (const route of ['/api/traces', '/api/traces/cedar-root']) {
    const { status, body } = await ask(route, { ...EVERYTHING, authorization: `Bearer ${PEER}` });
    expect(status).toBe(403);
    expect(body.error).toBe(PINNED_REFUSAL);
  }
});
