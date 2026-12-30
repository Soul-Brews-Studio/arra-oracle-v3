import { t } from 'elysia';
import { runOracleReindex, resolveIndexerRepoRoot } from '@/indexer/runner.ts';
import { indexRetrospectives, indexRetroFile } from '@/indexer/retro-index.ts';
import { ownVaultOfRetro, ownVaults, reindexOwnProjects, type OwnFilter } from '@/indexer/own-projects.ts';
import { DEFAULT_TENANT_ID, activeTenantId, currentTenantId, runWithTenant } from '@/middleware/tenant.ts';
import { indexRunDenied } from '@/server/index-run-rule.ts';
import { storeAdminDenied } from '@/server/store-admin.ts';
import { isAdminRequest } from '@/connect/identity.ts';
import { holdsMasterToken } from '@/middleware/all-spaces.ts';
import { isPrivateSpace } from '@/middleware/private-spaces.ts';
import { errorForLog } from '@/util/log-text.ts';
import { route } from '../route.ts';

type ReindexResult =
  | Awaited<ReturnType<typeof runOracleReindex>>
  | Awaited<ReturnType<typeof indexRetrospectives>>
  | Awaited<ReturnType<typeof indexRetroFile>>;

export interface ReindexDeps {
  resolveRepoRoot: (repoRoot?: string | null) => string;
  runFull: (opts: { repoRoot?: string | null; append?: boolean; onlyProjects?: OwnFilter; names?: boolean }) => Promise<ReindexResult>;
  runRetros: (repoRoot: string, onlyProjects?: OwnFilter) => Promise<ReindexResult>;
  runRetroFile: (repoRoot: string, filePath: string) => Promise<ReindexResult>;
  /** May this request index every project under the root? Default: the store admin (src/server/store-admin.ts). */
  isAdmin?: (request: Request) => boolean;
  /** May this request start a run for the space at all? (src/server/index-run-rule.ts) */
  denied?: typeof indexRunDenied;
}

const NEEDS_FILE = 'filePath is required for scope=retro-file';
const NOT_OWN_RETRO = "Not a retrospective of this space's own projects";

const defaultDeps: ReindexDeps = {
  resolveRepoRoot: resolveIndexerRepoRoot,
  runFull: runOracleReindex,
  runRetros: indexRetrospectives,
  runRetroFile: indexRetroFile,
};

export default route('POST /api/indexer/reindex', (app, path, deps: ReindexDeps = defaultDeps) => {
  const activeJobs = new Map<string, { id: string; startedAt: string }>();

  return app.post(path, async ({ body, set, request }) => {
    const requested = body ?? {};
    const scope = requested.scope ?? 'all';
    const wait = requested.wait !== false;
    const append = requested.append === true;
    const repoRoot = deps.resolveRepoRoot(requested.repoRoot);
    const jobId = `reindex-${Date.now()}`;
    const jobKey = activeTenantId();
    const activeJob = activeJobs.get(jobKey) ?? null;
    // #3388: with no path, a named space that is not the store admin indexes its own projects only (one run from the root that
    // collects only those, append mode). Every project under the root is an admin's run, in the default space too. A path is the gate's (index.ts).
    const isAdmin = deps.isAdmin ?? ((req: Request) => storeAdminDenied(req) === null);
    const denied = (deps.denied ?? indexRunDenied)(request, jobKey);
    if (denied) { set.status = denied.status; return { ok: false, error: denied.error }; }
    // A retrospective in a shared folder names nobody: the default space's run takes it. A private space's reads its own, with the server's token too.
    const ownOnly = jobKey !== DEFAULT_TENANT_ID && ((!requested.repoRoot?.trim() && !isAdmin(request)) || (scope !== 'all' && isPrivateSpace(jobKey)));
    const ownRetro = ownOnly && scope === 'retro-file' && requested.filePath
      ? ownVaultOfRetro(ownVaults(repoRoot, jobKey), requested.filePath) : undefined;
    if (ownOnly && scope === 'retro-file' && requested.filePath && !ownRetro) {
      set.status = 403;
      return { ok: false, error: NOT_OWN_RETRO };
    }
    const where = ownOnly ? {} : { repoRoot }; // a host path is not shown to a space that did not name it

    if (activeJob) {
      set.status = 409;
      return { ok: false, error: 'Reindex already running', activeJob };
    }

    const run = async () => {
      if (scope === 'retro-file') {
        if (!requested.filePath) throw new Error(NEEDS_FILE);
        if (!ownOnly) return deps.runRetroFile(repoRoot, requested.filePath);
        const { documents } = await deps.runRetroFile(ownRetro!.dir, ownRetro!.file) as { documents?: number };
        return { ok: true as const, documents, ownProjects: [ownRetro!.project] };
      }
      if (ownOnly) {
        const own = await reindexOwnProjects(jobKey, repoRoot, (root, onlyProjects) =>
          scope === 'retros' ? deps.runRetros(root, onlyProjects) : deps.runFull({ repoRoot: root, append: true, onlyProjects }));
        return { ok: own.ok, append: true, ownProjects: own.projects, ...(own.left ? { left: own.left } : {}) };
      }
      if (scope === 'retros') return deps.runRetros(repoRoot);
      // Which other spaces have files here is for the owner: not for any program on an open server.
      return deps.runFull({ repoRoot, append, ...(holdsMasterToken(request.headers) || isAdminRequest(request) ? { names: true } : {}) });
    };

    activeJobs.set(jobKey, { id: jobId, startedAt: new Date().toISOString() });
    const task = runWithTenant(currentTenantId(), run)
      .then((result) => ({ jobId, status: 'complete' as const, ...result }))
      .catch((err) => {
        const message = err instanceof Error ? err.message : String(err);
        // An own-projects run names no host path: the indexer's messages can carry one, so they stay in the server log.
        if (ownOnly) console.error(`[Indexer] own-project reindex for space ${jobKey} failed:`, errorForLog(err));
        return { ok: false as const, jobId, status: 'error' as const, ...where, error: ownOnly && message !== NEEDS_FILE ? 'Reindex failed' : message };
      })
      .finally(() => {
        activeJobs.delete(jobKey);
      });

    if (wait) return await task;

    // Ensure background failures are observed by the task catch above.
    void task;
    return { ok: true, jobId, status: 'started', ...where, scope, append: ownOnly ? true : append };
  }, {
    body: t.Optional(t.Object({
      repoRoot: t.Optional(t.String()),
      scope: t.Optional(t.Union([
        t.Literal('all'),
        t.Literal('retros'),
        t.Literal('retro-file'),
      ])),
      filePath: t.Optional(t.String()),
      wait: t.Optional(t.Boolean()),
      append: t.Optional(t.Boolean()),
    })),
    detail: {
      tags: ['indexer'],
      summary: 'Run SQLite/FTS reindex from the server process',
    },
  });
});
