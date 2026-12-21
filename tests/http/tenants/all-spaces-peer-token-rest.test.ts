// A paired oracle's token never reaches every space over REST (#3299): X-Oracle-Tenant: * with a peer token as Bearer
// is a 403, on an open server too.
import { afterEach, expect, test } from 'bun:test';
import { registerPeerToken, resetPeerTokens } from '@/mcp/peer-tokens.ts';
import { ask, EVERYTHING } from '@tests/_support/all-spaces-kit.ts';
import { PINNED_REFUSAL } from '@/middleware/all-spaces.ts';

const PEER = 'p'.repeat(40);
afterEach(() => resetPeerTokens());

test('a peer token asking for all spaces is refused with 403, on list and on search', async () => {
  registerPeerToken('neo', PEER, Date.now() + 60_000);
  for (const route of ['/api/list', '/api/search?q=everythingterm']) {
    const { status, body } = await ask(route, { ...EVERYTHING, authorization: `Bearer ${PEER}` });
    expect(status).toBe(403);
    expect(body.error).toBe(PINNED_REFUSAL);
  }
});
