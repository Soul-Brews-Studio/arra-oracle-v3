/**
 * One answer to "where is the vault, and why does it say that" (#2856).
 *
 * Before this, `vaultStatus()` returned `enabled:false, repo:null` whenever `vault_enabled` was
 * unset - even with a `vault_repo` that resolves to nothing - while `/api/settings` and
 * `/api/stats` echoed the raw `vault_repo` string and never resolved it. Three surfaces, three
 * answers. Every surface now builds from `describeVault`.
 */
import { getSetting } from '../db/index.ts';
import { resolveVaultPath } from './discovery.ts';

/** off: nothing configured. misconfigured: a repo is set but ghq cannot find it. */
export type VaultState = 'unconfigured' | 'disabled' | 'misconfigured' | 'ok';

export interface VaultReport {
  state: VaultState;
  repo: string | null;
  enabled: boolean;
  /** Resolved vault root (ghq), or null. Same value on every surface. */
  path: string | null;
  /** Where `repo` came from. */
  source: 'settings.vault_repo' | null;
  error?: string;
}

export function describeVault(input: {
  repo: string | null;
  enabled: boolean;
  resolve?: (repo: string) => string;
}): VaultReport {
  const { repo, enabled } = input;
  if (!repo) return { state: 'unconfigured', repo: null, enabled, path: null, source: null };
  const base = { repo, enabled, source: 'settings.vault_repo' as const };
  try {
    const path = (input.resolve ?? resolveVaultPath)(repo);
    return { ...base, state: enabled ? 'ok' : 'disabled', path };
  } catch (err) {
    return { ...base, state: 'misconfigured', path: null, error: err instanceof Error ? err.message : String(err) };
  }
}

export function currentVaultReport(): VaultReport {
  return describeVault({ repo: getSetting('vault_repo'), enabled: getSetting('vault_enabled') === 'true' });
}
