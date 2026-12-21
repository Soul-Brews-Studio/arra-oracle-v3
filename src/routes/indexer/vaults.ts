import fs from 'fs';
import path from 'path';
import { ORACLE_DATA_DIR } from '@/config.ts';
import { sqlite } from '@/db/index.ts';
import { resolveIndexerRepoRoot } from '@/indexer/runner.ts';
import { indexedByProject, scanVaultsAsync } from '@/indexer/vault-scan.ts';
import { readTenantId } from '@/middleware/tenant.ts';
import { route } from '../route.ts';

/** Where this server's vaults are: the indexer's root, and the vault copies under the data dir (all-vaults, as on M6). */
export function scanRoots(): string[] {
  const roots = [resolveIndexerRepoRoot(), path.join(ORACLE_DATA_DIR, 'all-vaults')];
  return roots.filter((root, i) => roots.indexOf(root) === i && fs.existsSync(root));
}

/**
 * The vault scanner (Nat 2026-12-21): every ψ vault under this server's roots, its markdown per area, its clones, and what
 * this space's index holds per project (with how much came from a clone). Read only. No path parameter: a caller cannot
 * point it at another folder.
 */
export default route('GET /api/indexer/vaults', (app, routePath) => app.get(routePath, async () => {
  return scanVaultsAsync(scanRoots(), indexedByProject(sqlite, readTenantId()));
}, {
  detail: {
    tags: ['indexer'],
    menu: { group: 'hidden' },
    summary: 'Vault scanner: every ψ vault, its markdown per area, its clones, and what the index holds (noise from clones)',
  },
}));
