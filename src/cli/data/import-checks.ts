/** Everything `data import` checks before it writes a byte (#3353). Each function throws a message that names the cause. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveDataDir } from '@/config/data-dir.ts';
import { ORACLE_DATA_DIR_NAME } from '@/const.ts';
import { localJournalEntries, MANIFEST_FORMAT, sha256File, type Manifest } from './manifest.ts';
import { insideOrEqual, isNonEmptyDir } from './paths.ts';

/** Unknown or newer format, a journal this checkout does not know, and every sha256 of every file. */
export function verifyExport(dir: string, m: Manifest): void {
  if (m.format !== MANIFEST_FORMAT) {
    const newer = typeof m.format === 'number' && m.format > MANIFEST_FORMAT;
    throw new Error(`refusing: manifest format ${String(m.format)} is ${newer ? 'newer than' : 'not'} the format this build reads (${MANIFEST_FORMAT})`);
  }
  const local = localJournalEntries();
  if (m.journalEntries > local) throw new Error(`refusing: the export has ${m.journalEntries} migrations, this checkout knows ${local}; update the checkout first`);
  for (const f of m.files) {
    if (f.kind === 'symlink') continue;
    if (f.path.split(/[\\/]/).includes('..') || path.isAbsolute(f.path)) throw new Error(`refusing: manifest path escapes the export: ${f.path}`);
    if (!f.sha256) continue;
    const file = path.join(dir, f.path);
    if (!fs.existsSync(file)) throw new Error(`refusing: ${f.path} is in the manifest but missing from ${dir}`);
    const got = sha256File(file);
    if (got !== f.sha256) throw new Error(`refusing: sha256 mismatch for ${f.path} (manifest ${f.sha256}, file ${got})`);
  }
}

/** A pid file in `to` naming a live process (kill -0): something is still running from there. */
export function assertNoLiveProcess(to: string): void {
  if (!fs.existsSync(to) || !fs.statSync(to).isDirectory()) return;
  for (const name of fs.readdirSync(to)) {
    if (!name.endsWith('.pid')) continue;
    const pid = Number.parseInt(fs.readFileSync(path.join(to, name), 'utf8').trim(), 10);
    if (!Number.isInteger(pid) || pid <= 0) continue;
    try { process.kill(pid, 0); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ESRCH') continue; }
    throw new Error(`refusing: ${path.join(to, name)} names pid ${pid}, which is running`);
  }
}

/** The target must be new: not the live data dir, not the real-home v2 dir (or inside either), not the export itself, empty. */
export function assertTargetFree(to: string, exportDir: string): void {
  const live = [
    resolveDataDir({ env: process.env, home: process.env.HOME?.trim() || os.homedir() }).dir,
    path.join(os.userInfo().homedir, ORACLE_DATA_DIR_NAME),
  ];
  for (const dir of live) if (insideOrEqual(to, dir)) throw new Error(`refusing: ${to} is the live data dir ${dir} or inside it`);
  if (insideOrEqual(to, exportDir) || insideOrEqual(exportDir, to)) throw new Error(`refusing: ${to} and the export ${exportDir} overlap`);
  assertNoLiveProcess(to);
  if (isNonEmptyDir(to)) throw new Error(`refusing: ${to} is not empty`);
  if (fs.existsSync(to) && !fs.statSync(to).isDirectory()) throw new Error(`refusing: ${to} exists and is not a directory`);
}

/** Text files that hold the old dir's absolute path: after the import they still point there, and nothing rewrites them. */
export function filesWithOldPath(dir: string, m: Manifest): string[] {
  const hits: string[] = [];
  for (const f of m.files) {
    if (f.kind !== 'file' || f.secret || f.size > 2_000_000) continue;
    try { if (fs.readFileSync(path.join(dir, f.path), 'utf8').includes(m.source)) hits.push(f.path); } catch { /* unreadable: not a hit */ }
  }
  return hits;
}
