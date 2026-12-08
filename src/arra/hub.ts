/**
 * Owner side of the hub: invite codes, node list, revoke. The door itself (join, token check, share, vault, search, doc,
 * snapshots) is the plugin `hub` (Soul-Brews-Studio/arra-hub); it reads and writes the same hub-state.json.
 *
 *   invite  one-use code, good for 10 minutes; the node it admits lasts `--for` (15m|1h|7d|forever)
 *   join    (the plugin) code → per-node token. The hub keeps only sha256 hashes of codes and tokens.
 *   revoke  token stops working at once; a RETIRED.md row records it. Nothing is deleted.
 */

import { isExpired, readConfig, readHubState, writeHubState } from './state.ts';
import { hashInviteCode, newInviteCode, parseDuration, timeLeft } from './tokens.ts';
import { retire } from './retire.ts';

const CODE_TTL_MS = 10 * 60_000;

export function hubName(): string {
  const hub = readConfig()?.hub;
  if (!hub) throw new Error('this arra is not a hub: arra init --hub --name <name> [dir]');
  return hub.name;
}

export function createInvite(input: { grant?: string; label?: string }, now = new Date()) {
  const name = hubName();
  const grant = (input.grant ?? '1h').trim().toLowerCase();
  parseDuration(grant);
  const label = input.label?.trim() || 'node';
  const code = newInviteCode();
  const state = readHubState();
  const codeExpiresAt = new Date(now.getTime() + CODE_TTL_MS).toISOString();
  state.invites.push({ codeHash: hashInviteCode(code), label, grant, createdAt: now.toISOString(), codeExpiresAt, usedAt: null, usedBy: null });
  writeHubState(state);
  return { hub: name, code, label, grant, codeExpiresAt };
}

export function listNodes(now = new Date()) {
  return readHubState().nodes.map(({ tokenHash: _hash, ...n }) => ({
    ...n,
    state: n.status === 'revoked' ? 'revoked' : isExpired(n.expiresAt, now) ? 'expired' : 'active',
    left: n.status === 'revoked' ? '-' : timeLeft(n.expiresAt, now),
  }));
}

export function listInvites(now = new Date()) {
  return readHubState().invites.map(({ codeHash: _hash, ...i }) => ({
    ...i, state: i.usedAt ? 'used' : isExpired(i.codeExpiresAt, now) ? 'expired' : 'open',
  }));
}

export function revokeNode(id: string, input: { why?: string; successor?: string } = {}, now = new Date()) {
  const state = readHubState();
  const node = state.nodes.find((n) => n.id === id);
  if (!node) throw new Error(`no node ${id} (arra hub nodes lists them)`);
  if (node.status === 'revoked') return { node: id, alreadyRevoked: true };
  node.status = 'revoked';
  node.revokedAt = now.toISOString();
  node.revokeReason = input.why?.trim() || 'revoked by hub owner';
  writeHubState(state);
  const retired = retire({
    thing: `hub node ${id} (${node.label})`,
    why: node.revokeReason,
    successor: input.successor?.trim() || 'nothing',
    back: `arra hub invite --label ${node.label}, then arra join on that machine`,
    by: hubName(),
  });
  return { node: id, revokedAt: node.revokedAt, retired };
}
