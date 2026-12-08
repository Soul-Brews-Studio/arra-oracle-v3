/**
 * What a paired oracle may do on /mcp (safety gates 3 and 4 of docs/memory-federation/SPEC.md, Paper F6):
 * it sees and calls only tools that declare a federation interface, a search answers from SHARED tiers only, and
 * every call is an audit row naming the peer (arguments hashed, never stored).
 */
import { createHash } from 'node:crypto';
import type { RuntimeMcpToolManifest } from '../tools/mcp-manifest.ts';

/** Tiers a peer may read. Personal tiers (resonance, learning, retro, dream) never answer a peer. */
export const SHARED_TIERS = ['principle', 'bible', 'religion'] as const;

type Extra = { authInfo?: { clientId?: string } } | undefined;

/** `peer:<name>` from the bearer verifier, else null (the server's own token, stdio, a person). */
export function peerOf(extra: Extra): string | null {
  const id = extra?.authInfo?.clientId;
  return id?.startsWith('peer:') ? id.slice(5) : null;
}

export const peerSees = (extra: Extra, tool: Pick<RuntimeMcpToolManifest, 'implements'>) =>
  !peerOf(extra) || (tool.implements?.length ?? 0) > 0;

export function peerRefusal(extra: Extra, tool: RuntimeMcpToolManifest): string | undefined {
  const peer = peerOf(extra);
  if (!peer || peerSees(extra, tool)) return undefined;
  return `Error: Tool "${tool.name}" is not offered to paired oracles (only tools that implement a federation interface).`;
}

/** Narrow a peer's arguments (search -> shared tiers) and write the audit row. Others pass through untouched. */
export function peerArgs(extra: Extra, tool: RuntimeMcpToolManifest, args: Record<string, unknown>): Record<string, unknown> {
  const peer = peerOf(extra);
  if (!peer) return args;
  const narrowed = tool.implements?.includes('arra.search/1') ? { ...args, tier: [...SHARED_TIERS] }
    : tool.implements?.includes('arra.chat/1') ? { ...args, from: peer } // who sent it is arra's word, never the caller's
    : args;
  void auditPeerCall(peer, tool, args);
  return narrowed;
}

async function auditPeerCall(peer: string, tool: RuntimeMcpToolManifest, args: Record<string, unknown>) {
  try {
    const [{ db }, { auditLog }] = await Promise.all([import('../db/index.ts'), import('../storage/audit-log.ts')]);
    const argsHash = createHash('sha256').update(JSON.stringify(args)).digest('hex').slice(0, 16);
    db.insert(auditLog).values({ who: `peer:${peer}`, what: JSON.stringify({ type: 'peer.call', tool: tool.name, interface: tool.implements ?? [], args_sha256: argsHash }), when: Date.now(), requestId: null }).run();
  } catch { /* the audit must never break the call */ }
}
