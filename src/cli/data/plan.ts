/**
 * What `data export` takes from a data dir, and what it leaves behind (#3353). Read only: lstat and readdir, nothing else.
 * Symlinks are recorded with their target and never followed.
 */
import fs from 'node:fs';
import path from 'node:path';

export type EntryKind = 'file' | 'db' | 'symlink';
export interface PlanEntry { path: string; kind: EntryKind; size: number; secret: boolean; target?: string }
export interface Skip { path: string; reason: string }
export interface Plan { entries: PlanEntry[]; skipped: Skip[] }
export interface PlanOptions { noSecrets: boolean; includeVaults: boolean }

/** Debris and live-process files: a backup or export of a backup is not part of the data, a pid or lock is not portable. */
const DEBRIS: Array<[RegExp, string]> = [
  [/-wal$/, 'wal file'], [/-shm$/, 'shm file'], [/-journal$/, 'journal file'], [/\.restoring$/, 'unfinished restore copy'], [/^restore-probe\./, 'restore lock probe'], [/\.backup-/, 'backup copy'], [/\.export-/, 'export copy'],
  [/^serve\.sh/, 'serve.sh (machine launch script)'], [/\.pid$/, 'pid file'], [/(^|[.-])lock$/, 'lock file'],
];
const SKIP_TOP_DIRS = new Map([
  ['attic', 'attic (retired files)'],
  ['private-vectors', 'private vectors (rebuilt from the notes)'],
]);
/** Vault trees are large and are rebuilt by the scanner; they travel only with --include-vaults. */
const VAULT_TOP_DIRS = new Set(['ψ', 'all-vaults']);
const SECRET = /(token|passkey|secret)/i;

export const isDatabase = (rel: string): boolean => rel === 'oracle.db' || rel === 'vectors.db' || /^tenants\/[^/]+\/oracle\.db$/.test(rel);

export function planExport(source: string, opts: PlanOptions): Plan {
  const plan: Plan = { entries: [], skipped: [] };
  const walk = (dir: string, relDir: string) => {
    for (const name of fs.readdirSync(dir).sort()) {
      const rel = relDir ? `${relDir}/${name}` : name;
      const full = path.join(dir, name);
      const top = rel.split('/')[0]!;
      const debris = DEBRIS.find(([re]) => re.test(name));
      if (debris) { plan.skipped.push({ path: rel, reason: debris[1] }); continue; }
      const skipTop = relDir ? undefined : SKIP_TOP_DIRS.get(name);
      if (skipTop) { plan.skipped.push({ path: rel, reason: skipTop }); continue; }
      if (!relDir && VAULT_TOP_DIRS.has(top) && !opts.includeVaults) { plan.skipped.push({ path: rel, reason: 'vault (use --include-vaults)' }); continue; }
      // What `notes restore` set aside (#3456): it can hold notes that were removed on purpose.
      if (!relDir && name.startsWith('before-restore-')) { plan.skipped.push({ path: rel, reason: 'files a restore set aside' }); continue; }
      const st = fs.lstatSync(full);
      if (st.isSymbolicLink()) {
        plan.entries.push({ path: rel, kind: 'symlink', size: 0, secret: false, target: fs.readlinkSync(full) });
      } else if (st.isDirectory()) {
        walk(full, rel);
      } else if (st.isFile()) {
        const db = isDatabase(rel);
        const secret = !db && SECRET.test(name);
        if (secret && opts.noSecrets) { plan.skipped.push({ path: rel, reason: 'secret (--no-secrets)' }); continue; }
        plan.entries.push({ path: rel, kind: db ? 'db' : 'file', size: st.size, secret });
      } else {
        plan.skipped.push({ path: rel, reason: 'not a regular file' });
      }
    }
  };
  walk(source, '');
  return plan;
}
