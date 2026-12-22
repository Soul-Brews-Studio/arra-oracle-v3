/**
 * Vault ingest (#3353, phase 4): index the picked vaults' own notes, one after another, in the background, into one space.
 *
 * Only vaults the scan finds under this server's own roots can be picked, and they are picked by project name: a caller
 * never hands in a path. Each vault is indexed with the normal indexer in append mode (it reads only a vault's own knowledge:
 * no clones, no links out, src/indexer/walk-markdown.ts) inside runWithTenant, so its rows land in that space.
 */
import path from 'path';
import { notOwnProject, ownRealPath } from './own-projects.ts';
import { runOracleReindex } from './runner.ts';
import { scanVaultsAsync } from './vault-scan.ts';
import { vaultScope } from './vault-scope.ts';
import { runWithTenant } from '../middleware/tenant.ts';

export interface IngestVaultResult { project: string; ok: boolean; error?: string }
export interface IngestJob {
  id: string;
  status: 'running' | 'done' | 'error';
  space: string;
  projects: string[];
  current: string | null;
  completed: number;
  results: IngestVaultResult[];
  startedAt: number;
  finishedAt: number | null;
}

export type IngestStart =
  | { ok: true; job: IngestJob }
  | { ok: false; status: 400 | 403 | 409; error: string; unknown?: string[]; notOwn?: string[]; job?: IngestJob };

/** The 409 for a busy server: it names the running job only to the space that owns it (#3388). */
function busy(running: IngestJob, space: string): IngestStart {
  return { ok: false, status: 409, error: 'An ingest is already running', ...(running.space === space ? { job: running } : {}) };
}

/** backup: true for the first vault of a job only: one database backup per ingest, not one per vault (400 vaults = 400 copies). */
type Indexer = (repoRoot: string, backup: boolean, onlyFiles?: (file: string) => boolean) => Promise<unknown>;
export const LINKED_VAULT = 'This vault is not in its own place here (its ψ is a link): ingest it by the name of the vault it links to';
const jobs = new Map<string, IngestJob>();
let running: IngestJob | null = null;

/** A job is seen by the space it ingests into; `viewer` null is an admin, who sees every job (#3388). A foreign job reads as missing. */
export function getIngestJob(id: string, viewer: string | null = null): IngestJob | undefined {
  const job = jobs.get(id);
  return job && (viewer === null || job.space === viewer) ? job : undefined;
}
export const runningIngest = (): IngestJob | null => running;
export function resetIngestForTests() { jobs.clear(); running = null; }

const indexVault: Indexer = (repoRoot, backup, onlyFiles) => runOracleReindex({ repoRoot, append: true, backup, onlyFiles });

/**
 * Check the picks against a fresh scan of the server's own roots, then start the job. Does not wait for it.
 * `ownOnly` (#3388, a named space that is not an admin): a pick must be the space's own by its real path too, and so must
 * every file the run keeps, so a ψ or a directory in it that links into another project's vault brings nothing in.
 */
export async function startIngest(
  opts: { projects: string[]; space: string; roots: string[]; tenant: string | undefined; ownOnly?: boolean },
  index: Indexer = indexVault,
): Promise<IngestStart> {
  if (running) return busy(running, opts.space);
  const projects = [...new Set(opts.projects)];
  if (projects.length === 0) return { ok: false, status: 400, error: 'Pick at least one vault' };
  const scan = await scanVaultsAsync(opts.roots);
  if (running) return busy(running, opts.space);
  const byProject = new Map(scan.vaults.map((v) => [v.project, v]));
  const unknown = projects.filter((p) => !byProject.has(p));
  if (unknown.length) return { ok: false, status: 400, error: 'Not a vault this server found under its own roots', unknown };
  const reallyOwn = (project: string) => ownRealPath(byProject.get(project)!.root, opts.space);
  const notOwn = opts.ownOnly ? projects.filter((p) => !reallyOwn(p)(byProject.get(p)!.psiDir)) : [];
  if (notOwn.length) return { ok: false, status: 403, error: notOwnProject(opts.space), notOwn };

  const job: IngestJob = {
    id: `ingest-${Date.now()}`, status: 'running', space: opts.space, projects, current: null,
    completed: 0, results: [], startedAt: Date.now(), finishedAt: null,
  };
  jobs.set(job.id, job);
  running = job;
  void (async () => {
    for (const project of projects) {
      job.current = project;
      const { root, psiDir } = byProject.get(project)!;
      try {
        await runWithTenant(opts.tenant, () => {
          // Asked from the scan's root: the run itself starts at the project directory, where this ψ would be the root's own.
          if (!vaultScope(root).reads(psiDir)) throw new Error(LINKED_VAULT);
          return index(path.dirname(psiDir), job.completed === 0, opts.ownOnly ? reallyOwn(project) : undefined);
        });
        job.results.push({ project, ok: true });
      } catch (err) {
        job.results.push({ project, ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      job.completed++;
    }
    job.current = null;
    job.status = job.results.some((r) => !r.ok) ? 'error' : 'done';
    job.finishedAt = Date.now();
    running = null;
  })();
  return { ok: true, job };
}
