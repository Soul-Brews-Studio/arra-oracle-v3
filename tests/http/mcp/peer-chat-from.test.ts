// arra.chat/1 (#3168): who sent a message is arra's word. A peer's `from` is replaced by its paired name, a member's by its login; a local call
// keeps what it sent; other interfaces are untouched.
import { expect, test } from 'bun:test';
import { peerArgs } from '@/mcp/peer-policy.ts';
import type { RuntimeMcpToolManifest } from '@/plugins/unified-manifest.ts';

const chat = { name: 'oracle_chat_receive', implements: ['arra.chat/1'] } as unknown as RuntimeMcpToolManifest;
const tiers = { name: 'oracle_tiers', implements: ['arra.tiers/1'] } as unknown as RuntimeMcpToolManifest;

test('a peer cannot pretend to be someone else: from is its paired name', () => {
  expect(peerArgs({ authInfo: { clientId: 'peer:white' } }, chat, { text: 'hi', from: 'nat' })).toEqual({ text: 'hi', from: 'white' });
  expect(peerArgs({ authInfo: { clientId: 'peer:white' } }, chat, { text: 'hi' })).toEqual({ text: 'hi', from: 'white' });
});

test('nor can a member: from names the member, whatever it sends', () => {
  const ann = { authInfo: { clientId: 'member:ann@acme.test', extra: { tenant: 'acme', scope: 'write' } } };
  for (const args of [{ text: 'hi', from: 'white' }, { text: 'hi' }]) expect(peerArgs(ann, chat, args)).toEqual({ text: 'hi', from: 'member:ann@acme.test' });
  expect(peerArgs(ann, tiers, { from: 'x' })).toEqual({ from: 'x' });
});

test('the owner\'s own call and other interfaces pass through', () => {
  expect(peerArgs({ authInfo: { clientId: 'arra-oracle-mcp-http' } }, chat, { text: 'hi', from: 'me' })).toEqual({ text: 'hi', from: 'me' });
  expect(peerArgs({ authInfo: { clientId: 'peer:white' } }, tiers, { x: 1 })).toEqual({ x: 1 });
});
