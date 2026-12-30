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
import { DEFAULT_TENANT_ID, currentTenantId } from '@/middleware/tenant.ts';
import { isPrivateSpace, PRIVATE_SPACE_REFUSAL } from '@/middleware/private-spaces.ts';
import { reindexOwnProjects } from '@/indexer/own-projects.ts';
import { indexRunDenied } from '@/server/index-run-rule.ts';
import { errorForLog } from '@/util/log-text.ts';
import { PrivateFilesInVault } from '@/vault/private-block.ts';
import { route } from '../route.ts';

export interface SyncDeps {
  migrate: (opts: MigrateOptions) => MigrateResult;
  spawnIndexer: () => void;
  /** A named space's reindex (#3388): its own projects only, into that space, in the background. */
  reindexOwn: (space: string) => void;
}

const defaultDeps: SyncDeps = {
  migrate: runMigrate,
  // #3388: only the default space starts the whole-vault reindex, so the child never inherits a server-wide ORACLE_TENANT_ID.
  spawnIndexer: () => {
    const env: Record<string, string | undefined> = { ...process.env };
    delete env.ORACLE_TENANT_ID;
    Bun.spawn(['bun', 'run', 'src/indexer/cli.ts'], {
      cwd: process.cwd(),
      env,
      stdout: 'inherit',
      stderr: 'inherit',
    });
  },
  reindexOwn: (space) => {
    void reindexOwnProjects(space).catch((err) => console.error(`[vault sync] own-project reindex for space ${space} failed:`, errorForLog(err)));
  },
};

export default route('POST /api/vault/sync', (app, path, options: Partial<SyncDeps> = {}) => {
  const deps: SyncDeps = { ...defaultDeps, ...options };
  return app.post(
    path,
    ({ body, set, request }) => {
      const dryRun = body?.dryRun === true;
      const reindex = body?.reindex === true;

      try {
        const tenantId = currentTenantId();
        // #3383: the vault is shared, so a private space may not sync into it.
        if (isPrivateSpace(tenantId)) { set.status = 403; return { ok: false, error: PRIVATE_SPACE_REFUSAL(tenantId!) }; }
        // Asked before anything is read or copied: the sync goes over every project, a dry run names them (src/server/index-run-rule.ts).
        const denied = indexRunDenied(request, tenantId ?? DEFAULT_TENANT_ID);
        if (denied) { set.status = denied.status; return { ok: false, error: denied.error }; }
        const migrateOpts = tenantId ? { dryRun, tenantId } : { dryRun };
        const result = deps.migrate(migrateOpts);

        let reindexSpawned = false;
        let reindexError: string | undefined;
        // The whole-vault reindex is the default space's: from a named space it would stamp every project's notes with
        // that space's id. A named space reindexes its own projects only (src/indexer/own-projects.ts).
        const named = !!tenantId && tenantId !== DEFAULT_TENANT_ID; // an explicit 'default' is the default space
        if (reindex && !dryRun && result.filesCopied > 0) {
          try {
            if (named) deps.reindexOwn(tenantId!); else deps.spawnIndexer();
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
          reindexScope: reindexSpawned ? (named ? 'own-projects' : 'all') : undefined,
          tenant: tenantId ? { id: tenantId, scope: 'vault_project' } : undefined,
          migrate: result,
        };
      } catch (err) {
        set.status = err instanceof PrivateFilesInVault ? 409 : 500;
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
