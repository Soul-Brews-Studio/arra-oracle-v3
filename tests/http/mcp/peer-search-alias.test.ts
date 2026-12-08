// arra.search/1 says {q}; oracle_search takes {query}. A peer's call is renamed to the tool's field, so a fed search
// from white no longer answers "Query cannot be empty" (2026-12-08). Shared tiers still apply.
import { expect, test } from 'bun:test';
import { peerArgs } from '@/mcp/peer-policy.ts';
import type { RuntimeMcpToolManifest } from '@/plugins/unified-manifest.ts';

const search = { name: 'oracle_search', implements: ['arra.search/1'], inputSchema: { type: 'object', properties: { query: {}, limit: {}, tier: {} } } } as unknown as RuntimeMcpToolManifest;
const white = { authInfo: { clientId: 'peer:white' } };

test('a peer sending the interface name q reaches the tool as query, still narrowed to shared tiers', () => {
  expect(peerArgs(white, search, { q: 'principle', limit: 5 })).toEqual({ query: 'principle', limit: 5, tier: ['principle', 'bible', 'religion'] });
});

test('a peer already sending the tool name keeps it; the owner\'s own call is untouched', () => {
  expect(peerArgs(white, search, { query: 'x' })).toEqual({ query: 'x', tier: ['principle', 'bible', 'religion'] });
  expect(peerArgs({ authInfo: { clientId: 'arra-oracle-mcp-http' } }, search, { q: 'x' })).toEqual({ q: 'x' });
});
