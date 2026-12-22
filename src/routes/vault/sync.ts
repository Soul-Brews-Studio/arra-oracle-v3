/**
 * POST /api/vault/sync — short-term fix for #926.
 *
 * Calls `migrate()` to pull every ghq repo's ψ/ into the aggregate vault
 * (what `oracle-vault migrate` does on the CLI), then optionally triggers
 * a background reindex so /api/list?type=retro surfaces fresh entries.
 *
 * Longer fix: multi-root indexer scan or push-on-save from /rrr writes.
 */

import { t } from 'elysia';
import { migrate as runMigrate, type MigrateOptions, type MigrateResult } from '@/vault/migrate.ts';
import { currentTenantId } from '@/middleware/tenant.ts';
import { isPrivateSpace, PRIVATE_SPACE_REFUSAL } from '@/middleware/private-spaces.ts';
import { route } from '../route.ts';

const NAMED_REINDEX_SKIPPED = 'reindex runs from the default space only: the indexer would index every project into this space';

export interface SyncDeps {
  migrate: (opts: MigrateOptions) => MigrateResult;
  spawnIndexer: (tenantId?: string) => void;
}

const defaultDeps: SyncDeps = {
  migrate: runMigrate,
  // #3388: the indexer reads ORACLE_TENANT_ID, so a named space's sync reindexes into that space, never `default`.
  spawnIndexer: (tenantId) => {
    const env: Record<string, string | undefined> = { ...process.env };
    if (tenantId) env.ORACLE_TENANT_ID = tenantId; else delete env.ORACLE_TENANT_ID;
    Bun.spawn(['bun', 'run', 'src/indexer/cli.ts'], {
      cwd: process.cwd(),
      env,
      stdout: 'inherit',
      stderr: 'inherit',
    });
  },
};

export default route('POST /api/vault/sync', (app, path, options: Partial<SyncDeps> = {}) => {
  const deps: SyncDeps = { ...defaultDeps, ...options };
  return app.post(
    path,
    ({ body, set }) => {
      const dryRun = body?.dryRun === true;
      const reindex = body?.reindex === true;

      try {
        const tenantId = currentTenantId();
        // #3383: the vault is shared, so a private space may not sync into it.
        if (isPrivateSpace(tenantId)) { set.status = 403; return { ok: false, error: PRIVATE_SPACE_REFUSAL(tenantId!) }; }
        const migrateOpts = tenantId ? { dryRun, tenantId } : { dryRun };
        const result = deps.migrate(migrateOpts);

        let reindexSpawned = false;
        let reindexError: string | undefined;
        // The indexer walks the whole vault root and has no project scope, so a named space's reindex would stamp
        // every project's notes with its id. Until the indexer can scope to a space, only the default space starts it.
        const reindexSkipped = reindex && !dryRun && tenantId ? NAMED_REINDEX_SKIPPED : undefined;
        if (reindex && !dryRun && !tenantId && result.filesCopied > 0) {
          try {
            deps.spawnIndexer(tenantId);
            reindexSpawned = true;
          } catch (err) {
            reindexError = err instanceof Error ? err.message : String(err);
          }
        }

        return {
          ok: true,
          dryRun,
          reindex: reindexSpawned,
          reindexError,
          reindexSkipped,
          tenant: tenantId ? { id: tenantId, scope: 'vault_project' } : undefined,
          migrate: result,
        };
      } catch (err) {
        set.status = 500;
        return { ok: false, error: (err as Error).message };
      }
    },
    {
      body: t.Optional(
        t.Object({
          dryRun: t.Optional(t.Boolean()),
          reindex: t.Optional(t.Boolean()),
        }),
      ),
      detail: {
        tags: ['vault'],
        menu: { group: 'admin', order: 950 },
        summary:
          'Pull all ghq ψ/ dirs into the aggregate vault (short-term #926 fix); optional background reindex',
      },
    },
  );
});
