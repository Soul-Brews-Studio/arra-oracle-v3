/**
 * Vault ingest (#3353, phase 4): index the picked vaults' own notes, one after another, in the background, into one space.
 *
 * Only vaults the scan finds under this server's own roots can be picked, and they are picked by project name: a caller
 * never hands in a path. Each vault is indexed with the normal indexer in append mode (it reads only a vault's own knowledge:
 * no clones, no links out, src/indexer/walk-markdown.ts) inside runWithTenant, so its rows land in that space.
 */
import path from 'path';
import { runOracleReindex } from './runner.ts';
import { scanVaultsAsync } from './vault-scan.ts';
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
  | { ok: false; status: 400 | 409; error: string; unknown?: string[]; job?: IngestJob };

/** backup: true for the first vault of a job only: one database backup per ingest, not one per vault (400 vaults = 400 copies). */
type Indexer = (repoRoot: string, backup: boolean) => Promise<unknown>;
const jobs = new Map<string, IngestJob>();
let running: IngestJob | null = null;

export const getIngestJob = (id: string): IngestJob | undefined => jobs.get(id);
export const runningIngest = (): IngestJob | null => running;
export function resetIngestForTests() { jobs.clear(); running = null; }

const indexVault: Indexer = (repoRoot, backup) => runOracleReindex({ repoRoot, append: true, backup });

/** Check the picks against a fresh scan of the server's own roots, then start the job. Does not wait for it. */
export async function startIngest(
  opts: { projects: string[]; space: string; roots: string[]; tenant: string | undefined },
  index: Indexer = indexVault,
): Promise<IngestStart> {
  if (running) return { ok: false, status: 409, error: 'An ingest is already running', job: running };
  const projects = [...new Set(opts.projects)];
  if (projects.length === 0) return { ok: false, status: 400, error: 'Pick at least one vault' };
  const scan = await scanVaultsAsync(opts.roots);
  if (running) return { ok: false, status: 409, error: 'An ingest is already running', job: running };
  const byProject = new Map(scan.vaults.map((v) => [v.project, v]));
  const unknown = projects.filter((p) => !byProject.has(p));
  if (unknown.length) return { ok: false, status: 400, error: 'Not a vault this server found under its own roots', unknown };

  const job: IngestJob = {
    id: `ingest-${Date.now()}`, status: 'running', space: opts.space, projects, current: null,
    completed: 0, results: [], startedAt: Date.now(), finishedAt: null,
  };
  jobs.set(job.id, job);
  running = job;
  void (async () => {
    for (const project of projects) {
      job.current = project;
      try {
        await runWithTenant(opts.tenant, () => index(path.dirname(byProject.get(project)!.psiDir), job.completed === 0));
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
