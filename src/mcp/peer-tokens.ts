/**
 * Tokens of paired oracles (docs/memory-federation/SPEC.md). A pairing plugin (arra-signal) registers the token a
 * peer was given; /mcp then accepts it as `peer:<name>`. Held as sha256 hashes in memory only: the plugin keeps its
 * peers and registers them again at start, so a core restart never revives a token the plugin has dropped.
 */
import { createHash } from 'node:crypto';

export interface PeerToken { peer: string; expiresAt: number | null }
const byHash = new Map<string, PeerToken>();
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

export const PEER_NAME = /^[a-z0-9][a-z0-9-]{0,31}$/;

export function registerPeerToken(peer: string, token: string, expiresAt: number | null): void {
  if (!PEER_NAME.test(peer)) throw new Error(`peer name must match ${PEER_NAME}`);
  if (token.length < 32) throw new Error('peer token too short');
  revokePeer(peer); // one live token per peer
  byHash.set(hash(token), { peer, expiresAt });
}

export function revokePeer(peer: string): boolean {
  let removed = false;
  for (const [h, t] of byHash) if (t.peer === peer) { byHash.delete(h); removed = true; }
  return removed;
}

/** The live peer a token belongs to, or null (unknown or expired — an expired one is dropped on sight). */
export function peerForToken(token: string, now = Date.now()): PeerToken | null {
  const h = hash(token);
  const found = byHash.get(h);
  if (!found) return null;
  if (found.expiresAt !== null && found.expiresAt <= now) { byHash.delete(h); return null; }
  return found;
}

export function livePeers(now = Date.now()): PeerToken[] {
  return [...byHash.values()].filter((t) => t.expiresAt === null || t.expiresAt > now);
}

/** Tests only. */
export function resetPeerTokens(): void { byHash.clear(); }
