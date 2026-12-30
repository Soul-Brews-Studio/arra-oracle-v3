/**
 * `data import <exportDir> --to <dir> [--dry-run]` (#3353). Verifies first, copies into <to>.partial, checks the copied
 * oracle.db, then renames. No migrations, no serve.sh edit, no path rewrite: the next step is printed, never run.
 */
import fs from 'node:fs';
import path from 'node:path';
import { integrityCheck, rowCounts } from '../data/copy-db.ts';
import { assertTargetFree, filesWithOldPath, verifyExport } from '../data/import-checks.ts';
import { readManifest, type Manifest } from '../data/manifest.ts';

export interface ImportOptions { exportDir: string; to?: string; dryRun?: boolean }
export interface ImportResult { to: string; manifest: Manifest; oldPathFiles: string[]; copied: number }

/** PRAGMA integrity_check and row counts of the copied oracle.db against what the export recorded. */
function checkCopiedDb(partial: string, m: Manifest): void {
  const entry = m.files.find((f) => f.path === 'oracle.db');
  const db = path.join(partial, 'oracle.db');
  if (!entry || !fs.existsSync(db)) return;
  const verdict = integrityCheck(db);
  if (verdict !== 'ok') throw new Error(`integrity_check failed on the copied oracle.db: ${verdict}`);
  const got = rowCounts(db);
  for (const [table, n] of Object.entries(entry.rows ?? {})) {
    if (got[table] !== n) throw new Error(`row count mismatch in oracle.db table ${table}: export ${n}, copy ${String(got[table])}`);
  }
}

export function runImport(opts: ImportOptions): ImportResult {
  if (!opts.to) throw new Error('--to <dir> is required: there is no default target');
  const exportDir = path.resolve(opts.exportDir);
  const to = path.resolve(opts.to);
  const manifest = readManifest(exportDir);
  verifyExport(exportDir, manifest);
  assertTargetFree(to, exportDir);
  const oldPathFiles = filesWithOldPath(exportDir, manifest);
  const copyable = manifest.files.filter((f) => f.kind !== 'symlink');
  if (opts.dryRun) return { to, manifest, oldPathFiles, copied: 0 };

  const partial = `${to}.partial`;
  if (fs.existsSync(partial)) throw new Error(`refusing: ${partial} already exists from an earlier attempt; look at it, then remove it`);
  try {
    fs.mkdirSync(partial, { recursive: true, mode: 0o700 });
    for (const f of copyable) {
      const dest = path.join(partial, f.path);
      fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 });
      fs.copyFileSync(path.join(exportDir, f.path), dest);
      if (f.secret) fs.chmodSync(dest, 0o600);
    }
    checkCopiedDb(partial, manifest);
    if (fs.existsSync(to)) fs.rmdirSync(to); // an empty dir: assertTargetFree let it through
    fs.renameSync(partial, to);
  } catch (e) {
    throw new Error(`${e instanceof Error ? e.message : String(e)}\nnothing was put at ${to}; the partial copy is left at ${partial}`);
  }
  return { to, manifest, oldPathFiles, copied: copyable.length };
}

export function parseImportArgs(args: string[]): ImportOptions {
  const opts: ImportOptions = { exportDir: '' };
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === '--to') opts.to = args[++i];
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a.startsWith('--')) throw new Error(`unknown flag: ${a}`);
    else if (!opts.exportDir) opts.exportDir = a;
    else throw new Error(`unexpected argument: ${a}`);
  }
  if (!opts.exportDir) throw new Error('usage: data import <exportDir> --to <dir> [--dry-run]');
  return opts;
}

/** args: everything after `data import`. */
export async function dataImportCommand(args: string[], out: (m: string) => void = console.log, err: (m: string) => void = console.error): Promise<number> {
  try {
    const opts = parseImportArgs(args);
    const r = runImport(opts);
    out(`${opts.dryRun ? 'dry run: would import' : 'imported'} ${r.manifest.files.length} manifest entries into ${r.to}`);
    for (const f of r.manifest.files) out(`  ${f.kind.padEnd(7)} ${f.path}${f.kind === 'symlink' ? ` -> ${f.target} (link, not recreated)` : ''}`);
    if (r.oldPathFiles.length) {
      out(`files that hold the old dir ${r.manifest.source} (not rewritten, edit by hand):`);
      for (const p of r.oldPathFiles) out(`  ${p}`);
    }
    out('next step (not done here, needs Nat): set ORACLE_DATA_DIR to the new dir in serve.sh and restart the server.');
    return 0;
  } catch (e) {
    err(e instanceof Error ? e.message : String(e));
    return 1;
  }
}
