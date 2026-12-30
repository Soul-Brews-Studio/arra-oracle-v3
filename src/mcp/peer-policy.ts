/**
 * What a paired oracle may do on /mcp (safety gates 3 and 4 of docs/memory-federation/SPEC.md, Paper F6):
 * it sees and calls only tools that declare a federation interface, a search answers from SHARED tiers only, and
 * every call is an audit row naming the peer (arguments hashed, never stored).
 */
import { createHash } from 'node:crypto';
import type { RuntimeMcpToolManifest } from '../tools/mcp-manifest.ts';
import { activeTenantId } from '../middleware/tenant.ts';
import { memberOf } from './member-policy.ts';
import { INTERFACES } from '../federation/interfaces.ts';

/**
 * Tiers `peer` may read: the enabled tiers shared with every peer (`shared: true`) or with this peer by name
 * (`shared: ["white"]`, issue #3170 step 3). A note is shared by moving it there. No shared tier = a key no tier has,
 * so a peer's search finds nothing instead of everything.
 */
export const NOTHING_SHARED = '-nothing-shared-';
export async function sharedTierKeys(peer: string): Promise<string[]> {
  try {
    const [{ getSetting }, { loadTiers }, { sharedWith }] = await Promise.all([import('../db/index.ts'), import('../tiers/store.ts'), import('../tiers/validate.ts')]);
    return loadTiers(getSetting).filter((t) => t.enabled && sharedWith(t.shared, peer)).map((t) => t.key);
  } catch { return []; }
}

type Extra = { authInfo?: { clientId?: string; extra?: Record<string, unknown> } } | undefined;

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

/** Narrow a peer's arguments (search -> shared tiers) and write the audit row. Who sends a chat message is arra's word, for a member too. Others pass through untouched. */
export function peerArgs(extra: Extra, tool: RuntimeMcpToolManifest, args: Record<string, unknown>, shared: readonly string[] = []): Record<string, unknown> {
  const peer = peerOf(extra);
  if (!peer) {
    const member = memberOf(extra); // a member's message says so: another name in `from` would pass for a paired oracle in the owner's session
    return member && tool.implements?.includes('arra.chat/1') ? { ...args, from: `member:${member.login}` } : args;
  }
  args = interfaceArgs(tool, args);
  const narrowed = tool.implements?.includes('arra.search/1') ? { ...args, tier: shared.length ? [...shared] : [NOTHING_SHARED] }
    : tool.implements?.includes('arra.chat/1') ? { ...args, from: peer } // who sent it is arra's word, never the caller's
    : args;
  void auditPeerCall(peer, tool, args);
  return narrowed;
}

/**
 * A peer sends the interface's names (`arra.search/1` {q}); the tool may name the field otherwise (oracle_search
 * {query}). Each alias the tool's schema declares gets the value, unless the caller already sent it (white -> m5
 * answered "Query cannot be empty", 2026-12-08).
 */
export function interfaceArgs(tool: Pick<RuntimeMcpToolManifest, 'implements' | 'inputSchema'>, args: Record<string, unknown>): Record<string, unknown> {
  const props = (tool.inputSchema as { properties?: Record<string, unknown> } | undefined)?.properties ?? {};
  const out = { ...args };
  for (const iface of INTERFACES) {
    if (!tool.implements?.includes(iface.id)) continue;
    for (const [field, names] of Object.entries(iface.aliases ?? {})) {
      if (!(field in args) || field in props) continue;
      const name = names.find((n) => n in props);
      if (name && !(name in out)) { out[name] = args[field]; delete out[field]; }
    }
  }
  return out;
}

async function auditPeerCall(peer: string, tool: RuntimeMcpToolManifest, args: Record<string, unknown>) {
  try {
    const [{ db }, { auditLog }] = await Promise.all([import('../db/index.ts'), import('../storage/audit-log.ts')]);
    const argsHash = createHash('sha256').update(JSON.stringify(args)).digest('hex').slice(0, 16);
    db.insert(auditLog).values({ who: `peer:${peer}`, what: JSON.stringify({ type: 'peer.call', tool: tool.name, interface: tool.implements ?? [], args_sha256: argsHash }), when: Date.now(), requestId: null, tenantId: activeTenantId() }).run();
  } catch { /* the audit must never break the call */ }
}
