/**
 * What core does when the `hub` plugin (the hub door, #3140) tells it something. The plugin cannot write core's tables, so it
 * announces and core writes (src/plugins/core-listeners.ts says how each entry is trusted, typed, debounced and contained).
 *
 *   hub:vault-changed { vault, path, sha, rel, by }   a note was committed to the hub vault: index it (`syncVault`), so a shared
 *       note is searchable without `arra sync`. Only a vault this hub is configured with is synced, by NAME, and at core's own
 *       path for it: the payload's `path` is only a hint, so a plugin cannot make core read another directory.
 *       Debounced per vault: a burst of shares is one sync.
 *   hub:knock { kind, nodeId, at }                    a caller was turned away: feed Topology's counters (door-log.ts).
 */
import { sqlite } from '@/db/index.ts';
import { recordKnock } from './door-log.ts';
import { readConfig } from './state.ts';
import { syncVault } from './vault.ts';
import type { CoreListener } from '@/plugins/core-listeners.ts';

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, max = 200): string | null => (typeof value === 'string' && value.length > 0 && value.length <= max ? value : null);

export const VAULT_SYNC_DEBOUNCE_MS = 300;

export const vaultChanged: CoreListener<{ vault: string }> = {
  owner: 'hub',
  topic: 'hub:vault-changed',
  parse: (payload) => { const vault = isRecord(payload) ? text(payload.vault) : null; return vault ? { vault } : null; },
  debounce: { ms: VAULT_SYNC_DEBOUNCE_MS, key: (value) => value.vault },
  handle: ({ vault }) => {
    const configured = readConfig()?.vaults.find((candidate) => candidate.name === vault);
    if (configured) syncVault(sqlite, configured);
  },
};

type Knock = { kind: 'stranger' | 'outside' | 'refused'; nodeId?: string };
export const knocked: CoreListener<Knock> = {
  owner: 'hub',
  topic: 'hub:knock',
  parse: (payload) => {
    if (!isRecord(payload) || (payload.kind !== 'stranger' && payload.kind !== 'outside' && payload.kind !== 'refused')) return null;
    const nodeId = text(payload.nodeId) ?? undefined;
    return payload.kind === 'refused' && !nodeId ? null : { kind: payload.kind, nodeId };
  },
  handle: ({ kind, nodeId }) => recordKnock(kind, nodeId),
};

export const doorListeners: ReadonlyArray<CoreListener<any>> = [vaultChanged, knocked];
