import { sqlite } from '@/db/index.ts';
import { resolveIndexerRepoRoot } from '@/indexer/runner.ts';
import { indexedByProject, scanVaultsAsync } from '@/indexer/vault-scan.ts';
import { readTenantId } from '@/middleware/tenant.ts';
import { route } from '../route.ts';

/**
 * The vault scanner (Nat 2026-12-21): every ψ vault under the indexer's root, its markdown per area, the clone noise under
 * ψ/learn/<org>/<repo>/origin, and the documents this space already holds per project. Read only. The root is the
 * indexer's own (ORACLE_REPO_ROOT, else the vault): a caller cannot point it at another folder.
 */
export default route('GET /api/indexer/vaults', (app, path) => app.get(path, async () => {
  return scanVaultsAsync(resolveIndexerRepoRoot(), indexedByProject(sqlite, readTenantId()));
}, {
  detail: {
    tags: ['indexer'],
    menu: { group: 'hidden' },
    summary: 'Vault scanner: every ψ vault under the indexer root, files per area, clone noise, documents already indexed',
  },
}));
