/**
 * /api/federation/* on a hub — the door other nodes use (#3110 step 4).
 *
 *   GET  /hub                  name + counts, for `arra discover` (private address, no token)
 *   POST /join                 one-use code → node token (private address, no token)
 *   POST /share                commit a note into the hub vault          ┐
 *   GET  /vault                the vault's markdown + commit, for sync   │ private address
 *   GET  /search?q=            shared rows only: ids, titles, scores     │ + live node token
 *   GET  /doc/:id              one shared document                       │
 *   GET|PUT /snapshots/:file   manual vector snapshots                   ┘
 *
 * A hub never serves its own private rows: search and doc only see `hub:<name>` sources.
 *
 * This file holds what the route files share; index.ts puts the private-address check in front of them.
 */

import { authenticateNode, HubAuthError } from '../../arra/hub.ts';
import { peerIp } from '../../arra/net.ts';
import { recordKnock } from '../../arra/door-log.ts';
import { readConfig } from '../../arra/state.ts';
import { bearerToken, denied } from '../arra/guard.ts';

export const SNAPSHOT_FILE = /^lancedb-[a-z0-9.-]+-[0-9a-f]{7,40}\.tar\.zst$/;

export function hubVault() {
  const config = readConfig();
  const vault = config?.vaults[0];
  if (!config?.hub || !vault) throw new Error('hub has no vault: arra init --hub --name <n> --vault <path>');
  return { name: config.hub.name, vault };
}

export function nodeOr401(request: Request, set: { status?: unknown }) {
  try {
    return { node: authenticateNode(bearerToken(request), peerIp(request)) };
  } catch (error) {
    if (error instanceof HubAuthError) {
      recordKnock(error.status === 401 ? 'stranger' : 'refused', error.nodeId);
      return { error: denied(set, error.status, error.message) };
    }
    throw error;
  }
}
