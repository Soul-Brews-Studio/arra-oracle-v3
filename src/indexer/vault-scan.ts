/**
 * Vault scanner (Nat 2026-12-21: "search for the indexer: the oracle vault scanner, so we can review it first").
 *
 * Walks every ψ vault the indexer reads under a root ({host}/{org}/{repo}/ψ, found by discoverProjectPsiDirs, plus the
 * root's own ψ) and says, per vault: how many markdown files sit in each area (memory/learnings, memory/retrospectives,
 * memory/resonance, writing, inbox, learn, lab ...), how many of them are NOISE, their bytes, the newest change, and how
 * many documents the index holds for that project. Read only: it never writes the index or the vault.
 *
 * Noise = ψ/learn/<org>/<repo>/origin/**: the source tree /learn clones or links in to study. The indexer reads it today
 * (collectPsiLearn skips only node_modules and .git), so another project's READMEs and docs become "learnings": on M5 that
 * was most of 559k documents (memory-oracle alone held 172k). The scanner shows it before anything is ingested.
 */
import fs from 'fs';
import path from 'path';
import { discoverProjectPsiDirs, inferProjectFromPath } from './discovery.ts';

export interface VaultArea { area: string; files: number; bytes: number; noise: boolean }
export interface VaultReport {
  project: string;
  psiDir: string;
  files: number;
  bytes: number;
  noiseFiles: number;
  noiseBytes: number;
  newest: number | null;
  areas: VaultArea[];
  indexed: number;
  truncated: boolean;
}
export interface VaultScanResult {
  root: string;
  vaults: VaultReport[];
  totals: { vaults: number; files: number; noiseFiles: number; bytes: number; indexed: number };
  tookMs: number;
}

const SKIP_DIRS = new Set(['node_modules', '.git']);
const TOP_AREAS = new Set(['writing', 'inbox', 'outbox', 'lab', 'active', 'archive', 'incubate', 'plans', 'crew', 'tenants', 'outputs']);
/** A runaway tree (a whole monorepo linked under origin/) stops being counted here; the report says it was cut. */
export const MAX_FILES_PER_VAULT = 250_000;

/** Which area a path inside ψ belongs to, and whether it is noise (a cloned source tree under learn/). */
export function areaOf(relInsidePsi: string): { area: string; noise: boolean } {
  const parts = relInsidePsi.split('/').filter(Boolean);
  const top = parts[0] ?? '';
  if (top === 'memory') return { area: parts.length > 2 ? `memory/${parts[1]}` : 'memory', noise: false };
  if (top === 'learn') {
    if (parts[1] === 'security-corpus') return { area: 'learn/security-corpus', noise: false };
    if (parts.length > 4 && parts[3] === 'origin') return { area: 'learn/origin', noise: true };
    return { area: 'learn', noise: false };
  }
  if (TOP_AREAS.has(top)) return { area: top, noise: false };
  return { area: parts.length > 1 ? 'other' : 'ψ root', noise: false };
}

function skippable(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return code === 'ENOENT' || code === 'EACCES' || code === 'ELOOP' || code === 'EPERM' || code === 'ENOTDIR';
}

/** Count the markdown under one ψ dir by area. Symlinks are followed once (each real dir walked once), as the indexer does. */
export function scanVault(psiDir: string, project: string): Omit<VaultReport, 'indexed'> {
  const areas = new Map<string, VaultArea>();
  const seen = new Set<string>();
  let files = 0, bytes = 0, noiseFiles = 0, noiseBytes = 0, newest: number | null = null, truncated = false;
  const stack: string[] = [psiDir];
  while (stack.length) {
    const dir = stack.pop()!;
    let real: string;
    try { real = fs.realpathSync(dir); } catch (err) { if (skippable(err)) continue; throw err; }
    if (seen.has(real)) continue;
    seen.add(real);
    let names: string[];
    try { names = fs.readdirSync(dir); } catch (err) { if (skippable(err)) continue; throw err; }
    for (const name of names) {
      if (SKIP_DIRS.has(name)) continue;
      const full = path.join(dir, name);
      let stat: fs.Stats;
      try { stat = fs.statSync(full); } catch (err) { if (skippable(err)) continue; throw err; }
      if (stat.isDirectory()) { stack.push(full); continue; }
      if (!name.endsWith('.md')) continue;
      if (files >= MAX_FILES_PER_VAULT) { truncated = true; stack.length = 0; break; }
      const rel = path.relative(psiDir, full).split(path.sep).join('/');
      const { area, noise } = areaOf(rel);
      const entry = areas.get(area) ?? { area, files: 0, bytes: 0, noise };
      entry.files++; entry.bytes += stat.size;
      areas.set(area, entry);
      files++; bytes += stat.size;
      if (noise) { noiseFiles++; noiseBytes += stat.size; }
      if (newest === null || stat.mtimeMs > newest) newest = stat.mtimeMs;
    }
  }
  const sorted = [...areas.values()].sort((a, b) => b.files - a.files || a.area.localeCompare(b.area));
  return { project, psiDir, files, bytes, noiseFiles, noiseBytes, newest: newest === null ? null : Math.round(newest), areas: sorted, truncated };
}

/** Every ψ vault under root, as the indexer finds them: {host}/{org}/{repo}/ψ, and the root's own ψ when it has one. */
export function findVaults(root: string): Array<{ psiDir: string; project: string }> {
  const out: Array<{ psiDir: string; project: string }> = [];
  const own = path.join(root, 'ψ');
  if (fs.existsSync(own) && fs.statSync(own).isDirectory()) out.push({ psiDir: own, project: '(root)' });
  for (const psiDir of discoverProjectPsiDirs(root)) {
    const rel = path.relative(root, psiDir).split(path.sep).join('/');
    out.push({ psiDir, project: inferProjectFromPath(`${rel}/`) ?? rel });
  }
  return out;
}

type Counts = Map<string, number>;

function result(root: string, vaults: VaultReport[], started: number): VaultScanResult {
  vaults.sort((a, b) => b.files - a.files || a.project.localeCompare(b.project));
  const totals = vaults.reduce((t, v) => ({
    vaults: t.vaults + 1, files: t.files + v.files, noiseFiles: t.noiseFiles + v.noiseFiles, bytes: t.bytes + v.bytes, indexed: t.indexed + v.indexed,
  }), { vaults: 0, files: 0, noiseFiles: 0, bytes: 0, indexed: 0 });
  return { root, vaults, totals, tookMs: Date.now() - started };
}

/** Scan every vault under root. `indexed` maps a project (github.com/org/repo, lower case) to its document count. */
export function scanVaults(root: string, indexed: Counts = new Map()): VaultScanResult {
  const started = Date.now();
  return result(root, findVaults(root).map(({ psiDir, project }) => ({ ...scanVault(psiDir, project), indexed: indexed.get(project) ?? 0 })), started);
}

/** The same scan for the server: it yields between vaults so one request never holds the event loop for the whole walk. */
export async function scanVaultsAsync(root: string, indexed: Counts = new Map()): Promise<VaultScanResult> {
  const started = Date.now();
  const vaults: VaultReport[] = [];
  for (const { psiDir, project } of findVaults(root)) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    vaults.push({ ...scanVault(psiDir, project), indexed: indexed.get(project) ?? 0 });
  }
  return result(root, vaults, started);
}

type Reader = { prepare: (sql: string) => { all: (...args: any[]) => unknown[] } }; // bun:sqlite Database or the db module

/** Documents the index holds per project, in one space (tenant) or in all of them. */
export function indexedByProject(sqlite: Reader, tenantId?: string): Counts {
  const rows = (tenantId
    ? sqlite.prepare('SELECT project, COUNT(*) AS n FROM oracle_documents WHERE tenant_id = ? GROUP BY project').all(tenantId)
    : sqlite.prepare('SELECT project, COUNT(*) AS n FROM oracle_documents GROUP BY project').all()) as Array<{ project: string | null; n: number }>;
  const counts: Counts = new Map();
  for (const row of rows) if (row.project) counts.set(row.project.toLowerCase(), Number(row.n));
  return counts;
}
