/**
 * Vault scanner (Nat 2026-12-21: "search for the indexer: the oracle vault scanner, so we can review it first").
 *
 * Walks every ψ vault under one or more roots ({host}/{org}/{repo}/ψ, plus a root's own ψ) and says, per vault: the
 * markdown in each area (memory/learnings, memory/retrospectives, memory/resonance, writing, inbox, learn, lab ...), bytes,
 * the newest change, how many CLONES it holds, and what the index already holds for that project: all its documents and
 * how many of them are NOISE. Read only: it never writes the index or the vault.
 *
 * A clone is ψ/learn/<org>/<repo>/origin: the source tree /learn copies or links in to study. The scanner counts each one
 * and does not walk it (a linked monorepo is walked again for every vault that links it: the first version took longer
 * than 20 minutes over M5's /opt/Code). The indexer DOES read clones today (collectPsiLearn skips only node_modules and
 * .git), so their documents are counted from the index instead: on M5, 427,232 of 559,257 documents (76%) came from a
 * path through ψ/learn/.../origin/.
 */
import type { Database } from 'bun:sqlite';
import fs from 'fs';
import path from 'path';
import { inferProjectFromPath } from './discovery.ts';
import { vaultScope } from './vault-scope.ts';
import { privateSpaceOfProject } from '../middleware/private-spaces.ts';
import { openRows } from '@/indexer/closed-notes.ts';
import { realPlace } from '@/util/state-file.ts';

export interface VaultArea { area: string; files: number; bytes: number }
export interface VaultReport {
  project: string;
  root: string;
  psiDir: string;
  files: number;
  bytes: number;
  newest: number | null;
  areas: VaultArea[];
  clones: number;
  /** Symlinks that lead out of the vault: counted, not walked. */
  links: number;
  indexed: number;
  noiseIndexed: number;
  truncated: boolean;
}
export interface IndexedCount { project: string; indexed: number; noiseIndexed: number }
export interface VaultScanResult {
  roots: string[];
  vaults: VaultReport[];
  /** Projects the index holds with no vault under these roots (biggest first, at most 50). */
  indexOnly: IndexedCount[];
  totals: { vaults: number; files: number; bytes: number; clones: number; links: number; indexed: number; noiseIndexed: number };
  tookMs: number;
}

const SKIP_DIRS = new Set(['node_modules', '.git']);
const HOSTS = ['github.com', 'gitlab.com', 'bitbucket.org'];
export const VAULT_HOSTS: readonly string[] = HOSTS;
const TOP_AREAS = new Set(['writing', 'inbox', 'outbox', 'lab', 'active', 'archive', 'incubate', 'plans', 'crew', 'tenants', 'outputs', 'family']);
/** A runaway vault stops being counted here; the report says it was cut. */
export const MAX_FILES_PER_VAULT = 100_000;

/** ψ/learn/<org>/<repo>/origin, as a path inside ψ: a clone (counted, never walked). */
export const isClonePath = (relInsidePsi: string): boolean => {
  const parts = relInsidePsi.split('/').filter(Boolean);
  return parts.length === 4 && parts[0] === 'learn' && parts[3] === 'origin';
};

/** Which area a file inside ψ belongs to. */
export function areaOf(relInsidePsi: string): string {
  const parts = relInsidePsi.split('/').filter(Boolean);
  const top = parts[0] ?? '';
  if (top === 'memory') return parts.length > 2 ? `memory/${parts[1]}` : 'memory';
  if (top === 'learn') return parts[1] === 'security-corpus' ? 'learn/security-corpus' : 'learn';
  if (TOP_AREAS.has(top)) return top;
  return parts.length > 1 ? 'other' : 'ψ root';
}

function skippable(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return code === 'ENOENT' || code === 'EACCES' || code === 'ELOOP' || code === 'EPERM' || code === 'ENOTDIR';
}

const inside = (child: string, parent: string) => child === parent || child.startsWith(parent + path.sep);

/**
 * One ψ dir: markdown per area. A clone (learn/<org>/<repo>/origin) is counted, not walked. A symlink that leads OUT of
 * the vault is counted as a link, not walked: what it points at is another repo's knowledge (scanned as its own vault), and
 * following such links walked whole repos (one M5 vault, arra-oracle-v4, never finished). A link that stays inside is followed once.
 */
export function scanVault(psiDir: string, project: string, root: string): Omit<VaultReport, 'indexed' | 'noiseIndexed'> {
  const areas = new Map<string, VaultArea>();
  const seen = new Set<string>();
  let files = 0, bytes = 0, clones = 0, links = 0, newest: number | null = null, truncated = false;
  let realRoot = psiDir;
  try { realRoot = realPlace(psiDir); } catch { /* keep the path */ }
  const stack: string[] = [psiDir];
  while (stack.length) {
    const dir = stack.pop()!;
    if (dir !== psiDir && isClonePath(path.relative(psiDir, dir).split(path.sep).join('/'))) { clones++; continue; }
    let real: string;
    try { real = realPlace(dir); } catch (err) { if (skippable(err)) continue; throw err; }
    if (seen.has(real)) continue;
    seen.add(real);
    let names: string[];
    try { names = fs.readdirSync(dir); } catch (err) { if (skippable(err)) continue; throw err; }
    for (const name of names) {
      if (SKIP_DIRS.has(name)) continue;
      const full = path.join(dir, name);
      let stat: fs.Stats;
      try {
        stat = fs.lstatSync(full);
        if (stat.isSymbolicLink()) {
          const target = realPlace(full);
          if (!inside(target, realRoot)) { links++; continue; }
          stat = fs.statSync(full);
        }
      } catch (err) { if (skippable(err)) continue; throw err; }
      if (stat.isDirectory()) { stack.push(full); continue; }
      if (!name.endsWith('.md')) continue;
      if (files >= MAX_FILES_PER_VAULT) { truncated = true; stack.length = 0; break; }
      const area = areaOf(path.relative(psiDir, full).split(path.sep).join('/'));
      const entry = areas.get(area) ?? { area, files: 0, bytes: 0 };
      entry.files++; entry.bytes += stat.size;
      areas.set(area, entry);
      files++; bytes += stat.size;
      if (newest === null || stat.mtimeMs > newest) newest = stat.mtimeMs;
    }
  }
  const sorted = [...areas.values()].sort((a, b) => b.files - a.files || a.area.localeCompare(b.area));
  return { project, root, psiDir, files, bytes, newest: newest === null ? null : Math.round(newest), areas: sorted, clones, links, truncated };
}

const isDir = (p: string) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const list = (p: string) => { try { return fs.readdirSync(p).sort(); } catch { return []; } };

/** Every ψ vault under root, as the indexer lays them out: {host}/{org}/{repo}/ψ, and the root's own ψ, minus private spaces' vaults. Quiet.
 *  `keep` replaces the private-space rule for a caller that has its own (own-projects.ts: a space's own vaults). */
export function findVaults(root: string, keep: (project: string) => boolean = (p) => !privateSpaceOfProject(p)): Array<{ psiDir: string; project: string }> {
  const out: Array<{ psiDir: string; project: string }> = [];
  if (isDir(path.join(root, 'ψ'))) out.push({ psiDir: path.join(root, 'ψ'), project: '(root)' });
  for (const host of HOSTS) {
    for (const org of list(path.join(root, host))) {
      for (const repo of list(path.join(root, host, org))) {
        const psiDir = path.join(root, host, org, repo, 'ψ');
        const project = inferProjectFromPath(`${host}/${org}/${repo}/ψ/`) ?? `${host}/${org}/${repo}`.toLowerCase();
        // a private space's vault is never listed or ingested into another space (#3383)
        if (isDir(psiDir) && keep(project)) out.push({ psiDir, project });
      }
    }
  }
  return out;
}

export type IndexCounts = Map<string, { total: number; noise: number }>;

function finish(roots: string[], vaults: VaultReport[], indexed: IndexCounts, started: number): VaultScanResult {
  vaults.sort((a, b) => b.indexed - a.indexed || b.files - a.files || a.project.localeCompare(b.project));
  const onDisk = new Set(vaults.map((v) => v.project));
  const indexOnly = [...indexed].filter(([project]) => !onDisk.has(project))
    .map(([project, c]) => ({ project, indexed: c.total, noiseIndexed: c.noise }))
    .sort((a, b) => b.indexed - a.indexed).slice(0, 50);
  const totals = { vaults: vaults.length, files: 0, bytes: 0, clones: 0, links: 0, indexed: 0, noiseIndexed: 0 };
  for (const v of vaults) { totals.files += v.files; totals.bytes += v.bytes; totals.clones += v.clones; totals.links += v.links; totals.indexed += v.indexed; totals.noiseIndexed += v.noiseIndexed; }
  return { roots, vaults, indexOnly, totals, tookMs: Date.now() - started };
}

function* vaultsOf(roots: string[]) {
  const seen = new Set<string>();
  for (const root of roots) {
    const scope = vaultScope(root);
    for (const vault of findVaults(root)) {
      if (!scope.reads(vault.psiDir)) continue; // a second name for another vault: it must not stand in for that vault below (#3388)
      let real = vault.psiDir;
      try { real = fs.realpathSync(vault.psiDir); } catch { /* keep the path */ }
      if (seen.has(real)) continue; // the same vault reached from two roots
      seen.add(real);
      yield { ...vault, root };
    }
  }
}

const withIndex = (v: Omit<VaultReport, 'indexed' | 'noiseIndexed'>, indexed: IndexCounts): VaultReport =>
  ({ ...v, indexed: indexed.get(v.project)?.total ?? 0, noiseIndexed: indexed.get(v.project)?.noise ?? 0 });

/** Scan every vault under the roots, joined with the index's counts per project (github.com/org/repo, lower case). */
export function scanVaults(roots: string[], indexed: IndexCounts = new Map(), onVault?: (v: VaultReport, ms: number) => void): VaultScanResult {
  const started = Date.now();
  const vaults = [...vaultsOf(roots)].map(({ psiDir, project, root }) => {
    const t0 = Date.now();
    const report = withIndex(scanVault(psiDir, project, root), indexed);
    onVault?.(report, Date.now() - t0);
    return report;
  });
  return finish(roots, vaults, indexed, started);
}

/** The same scan for the server: it yields between vaults so one request never holds the event loop for the whole walk. */
export async function scanVaultsAsync(roots: string[], indexed: IndexCounts = new Map()): Promise<VaultScanResult> {
  const started = Date.now();
  const vaults: VaultReport[] = [];
  for (const { psiDir, project, root } of vaultsOf(roots)) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    vaults.push(withIndex(scanVault(psiDir, project, root), indexed));
  }
  return finish(roots, vaults, indexed, started);
}

type Reader = { prepare: (sql: string) => { all: (...args: any[]) => unknown[] } }; // bun:sqlite Database or the db module

/** Documents the index holds per project, and how many came from a clone path (ψ/learn/.../origin/), in one space or all. */
export function indexedByProject(sqlite: Reader, tenantId?: string): IndexCounts {
  const sql = `SELECT project, COUNT(*) AS n, SUM(CASE WHEN source_file LIKE '%ψ/learn/%/origin/%' THEN 1 ELSE 0 END) AS noise
    FROM oracle_documents ${tenantId ? 'WHERE tenant_id = ?' : 'WHERE 1 = 1'}${openRows(sqlite as unknown as Database, 'oracle_documents')} GROUP BY project`;
  const rows = (tenantId ? sqlite.prepare(sql).all(tenantId) : sqlite.prepare(sql).all()) as Array<{ project: string | null; n: number; noise: number | null }>;
  const counts: IndexCounts = new Map();
  for (const row of rows) if (row.project) counts.set(row.project.toLowerCase(), { total: Number(row.n), noise: Number(row.noise ?? 0) });
  return counts;
}
