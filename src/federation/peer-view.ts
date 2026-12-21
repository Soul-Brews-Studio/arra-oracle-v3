/**
 * The Studio Federation view (issue #3170 step 4): per paired oracle, which tiers it may search (shared with every
 * peer, or with it by name) and how many notes they hold, plus its last calls on /mcp (the `peer:<name>` audit rows
 * written by src/mcp/peer-policy.ts). Peers are the live pairing tokens, the names in tier share lists, and every
 * name with an audit row, so a peer that unpaired still shows what it did. Read-only; never a token.
 */
import type { Database } from 'bun:sqlite';
import type { Tier } from '../tiers/types.ts';
import { sharedWith } from '../tiers/validate.ts';

export interface PeerCall { at: number; tool: string; interface: string[] }
export interface PeerTier { key: string; label: string; color: string; count: number; to: 'all' | 'named' }
export interface FederationPeer {
  name: string;
  /** a pairing token is registered for it now */
  paired: boolean;
  expiresAt: number | null;
  tiers: PeerTier[];
  notes: number;
  calls: PeerCall[];
}
export interface FederationView { peers: FederationPeer[]; everyone: PeerTier[] }
export interface PeerViewInput {
  tiers: Tier[];
  counts: Record<string, number>;
  live: Array<{ peer: string; expiresAt: number | null }>;
  /** calls kept per peer, newest first */
  calls?: number;
}

const PEER_FROM = 'peer:', PEER_TO = 'peer;'; // a range on the who index: every who that starts with "peer:"

function auditedPeers(sqlite: Pick<Database, 'prepare'>): string[] {
  const rows = sqlite.prepare('SELECT DISTINCT who FROM audit_log WHERE who >= ? AND who < ? LIMIT 200').all(PEER_FROM, PEER_TO) as Array<{ who: string }>;
  return rows.map((r) => r.who.slice(PEER_FROM.length));
}

function lastCalls(sqlite: Pick<Database, 'prepare'>, peer: string, limit: number): PeerCall[] {
  const rows = sqlite.prepare('SELECT what, "when" AS at FROM audit_log WHERE who = ? ORDER BY id DESC LIMIT ?').all(`${PEER_FROM}${peer}`, limit * 4) as Array<{ what: string; at: number }>;
  const out: PeerCall[] = [];
  for (const r of rows) {
    try {
      const what = JSON.parse(r.what) as { type?: string; tool?: string; interface?: unknown };
      if (what.type !== 'peer.call' || typeof what.tool !== 'string') continue;
      out.push({ at: r.at, tool: what.tool, interface: Array.isArray(what.interface) ? what.interface.map(String) : [] });
    } catch { /* not a peer call row */ }
    if (out.length >= limit) break;
  }
  return out;
}

export function federationView(sqlite: Pick<Database, 'prepare'>, input: PeerViewInput): FederationView {
  const limit = Math.min(Math.max(input.calls ?? 10, 1), 50);
  const shared = input.tiers.filter((t) => t.enabled && t.shared);
  const tierOf = (t: Tier): PeerTier => ({ key: t.key, label: t.label, color: t.color, count: input.counts[t.key] ?? 0, to: t.shared === true ? 'all' : 'named' });
  const live = new Map(input.live.map((p) => [p.peer, p.expiresAt]));
  const named = shared.flatMap((t) => (Array.isArray(t.shared) ? t.shared : []));
  const names = [...new Set([...live.keys(), ...named, ...auditedPeers(sqlite)])].sort();
  const peers = names.map((name): FederationPeer => {
    const tiers = shared.filter((t) => sharedWith(t.shared, name)).map(tierOf);
    return {
      name, paired: live.has(name), expiresAt: live.get(name) ?? null,
      tiers, notes: tiers.reduce((n, t) => n + t.count, 0), calls: lastCalls(sqlite, name, limit),
    };
  });
  return { peers, everyone: shared.filter((t) => t.shared === true).map(tierOf) };
}
