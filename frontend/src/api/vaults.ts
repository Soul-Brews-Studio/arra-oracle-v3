import { API_BASE } from './oracle';

export interface VaultArea { area: string; files: number; bytes: number }
export interface Vault {
  project: string; root: string; psiDir: string; files: number; bytes: number; newest: number | null;
  areas: VaultArea[]; clones: number; links: number; indexed: number; noiseIndexed: number; truncated: boolean;
}
export interface VaultScan {
  roots: string[]; vaults: Vault[];
  totals: { vaults: number; files: number; bytes: number; clones: number; links: number; indexed: number; noiseIndexed: number };
  tookMs: number;
}
export interface IngestJob {
  id: string; status: 'running' | 'done' | 'error'; space: string; projects: string[]; current: string | null;
  completed: number; results: Array<{ project: string; ok: boolean; error?: string }>; startedAt: number; finishedAt: number | null;
}

/** GET /api/indexer/vaults: every ψ vault under the server's roots, and what the index holds for each. */
export async function loadVaults(): Promise<VaultScan> {
  const res = await fetch(`${API_BASE}/indexer/vaults`);
  if (!res.ok) throw new Error(`vaults ${res.status}`);
  return res.json();
}

/** POST /api/indexer/vaults/ingest: the picked vaults' own notes into a space (background job). */
export async function startIngest(projects: string[], space: string): Promise<IngestJob> {
  const res = await fetch(`${API_BASE}/indexer/vaults/ingest`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ projects, space }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error ?? `ingest ${res.status}`);
  return body.job;
}

export async function loadIngest(id: string, space: string): Promise<IngestJob> {
  // The job belongs to the space it ingests into (#3388), which the page's picker may differ from the header's: name it.
  const res = await fetch(`${API_BASE}/indexer/vaults/ingest/${encodeURIComponent(id)}`, { headers: { 'X-Oracle-Tenant': space } });
  if (!res.ok) throw new Error(`ingest ${res.status}`);
  return (await res.json()).job;
}
