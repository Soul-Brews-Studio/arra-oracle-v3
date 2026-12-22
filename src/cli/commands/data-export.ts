/**
 * `data export <outDir> [--from <dir>] [--dry-run] [--no-secrets] [--include-vaults]` (#3353).
 * Reads the source dir and never writes to it: databases are copied with VACUUM INTO from a read-only connection.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveDataDir } from '@/config/data-dir.ts';
import { rowCounts, vacuumInto } from '../data/copy-db.ts';
import { gitSha, localJournalEntries, MANIFEST_FILE, MANIFEST_FORMAT, packageVersion, sha256File, type Manifest, type ManifestFile } from '../data/manifest.ts';
import { insideOrEqual, isNonEmptyDir } from '../data/paths.ts';
import { hasJournal, JOURNAL_NOTICE } from '../notes/side-files.ts';
import { planExport, type Plan } from '../data/plan.ts';

export interface ExportOptions { outDir: string; from?: string; dryRun?: boolean; noSecrets?: boolean; includeVaults?: boolean }
export interface ExportResult { source: string; outDir: string; plan: Plan; manifest?: Manifest }

export function runExport(opts: ExportOptions): ExportResult {
  const source = path.resolve(opts.from ?? resolveDataDir({ env: process.env, home: process.env.HOME?.trim() || os.homedir() }).dir);
  const outDir = path.resolve(opts.outDir);
  if (!fs.existsSync(source) || !fs.statSync(source).isDirectory()) throw new Error(`source data dir not found: ${source}`);
  if (insideOrEqual(outDir, source)) throw new Error(`refusing: ${outDir} is the source dir or inside it (${source})`);
  if (isNonEmptyDir(outDir)) throw new Error(`refusing: ${outDir} is not empty`);
  const plan = planExport(source, { noSecrets: !!opts.noSecrets, includeVaults: !!opts.includeVaults });
  if (opts.dryRun) return { source, outDir, plan };
  // A copy without the journal would be half a database, and no read-only open can roll it back (#3456).
  const stopped = plan.entries.find((e) => e.kind === 'db' && path.basename(e.path) === 'oracle.db' && hasJournal(path.join(source, e.path)));
  if (stopped) throw new Error(`nothing was exported: ${JOURNAL_NOTICE}`);

  fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });
  fs.chmodSync(outDir, 0o700);
  const files: ManifestFile[] = [];
  for (const e of plan.entries) {
    if (e.kind === 'symlink') { files.push({ path: e.path, kind: 'symlink', size: 0, target: e.target }); continue; }
    const from = path.join(source, e.path);
    const to = path.join(outDir, e.path);
    fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
    if (e.kind === 'db') vacuumInto(from, to); else fs.copyFileSync(from, to);
    if (e.secret) fs.chmodSync(to, 0o600);
    const item: ManifestFile = { path: e.path, kind: e.kind, size: fs.statSync(to).size };
    if (e.secret) item.secret = true; else item.sha256 = sha256File(to);
    if (e.kind === 'db') item.rows = rowCounts(to);
    files.push(item);
  }
  const manifest: Manifest = {
    format: MANIFEST_FORMAT, source, sourceReal: fs.realpathSync(source), createdAt: new Date().toISOString(), packageVersion: packageVersion(),
    ...(gitSha() ? { gitSha: gitSha() } : {}),
    journalEntries: localJournalEntries(), files, skipped: plan.skipped,
  };
  fs.writeFileSync(path.join(outDir, MANIFEST_FILE), JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 });
  return { source, outDir, plan, manifest };
}

export function parseExportArgs(args: string[]): ExportOptions {
  const opts: ExportOptions = { outDir: '' };
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === '--from') { opts.from = args[++i]; if (!opts.from) throw new Error('--from needs a directory'); }
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--no-secrets') opts.noSecrets = true;
    else if (a === '--include-vaults') opts.includeVaults = true;
    else if (a.startsWith('--')) throw new Error(`unknown flag: ${a}`);
    else if (!opts.outDir) opts.outDir = a;
    else throw new Error(`unexpected argument: ${a}`);
  }
  if (!opts.outDir) throw new Error('usage: data export <outDir> [--from <dir>] [--dry-run] [--no-secrets] [--include-vaults]');
  return opts;
}

/** args: everything after `data export`. */
export async function dataExportCommand(args: string[], out: (m: string) => void = console.log, err: (m: string) => void = console.error): Promise<number> {
  try {
    const opts = parseExportArgs(args);
    const r = runExport(opts);
    out(`${opts.dryRun ? 'dry run: would export' : 'exported'} ${r.plan.entries.length} entries from ${r.source} to ${r.outDir}`);
    for (const e of r.plan.entries) out(`  ${e.kind.padEnd(7)} ${e.path}${e.secret ? '  (secret, no hash)' : ''}${e.target ? ` -> ${e.target} (link, not followed)` : ''}`);
    for (const s of r.plan.skipped) out(`  skip    ${s.path}  (${s.reason})`);
    return 0;
  } catch (e) {
    err(e instanceof Error ? e.message : String(e));
    return 1;
  }
}
