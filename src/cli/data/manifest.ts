/** manifest.json of a data export (#3353): what was copied, how big, and its sha256. Secrets are listed without a hash. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import type { EntryKind } from './plan.ts';

export const MANIFEST_FORMAT = 1;
export const MANIFEST_FILE = 'manifest.json';
const REPO_ROOT = path.resolve(import.meta.dir, '../../..');

export interface ManifestFile {
  path: string; kind: EntryKind; size: number;
  sha256?: string; secret?: boolean; target?: string; rows?: Record<string, number>;
}
export interface Manifest {
  format: number; source: string;
  /** `source` with every link resolved: `notes --apply` takes only a backup of the data dir it works on (#3456). */
  sourceReal?: string;
  createdAt: string; packageVersion: string; gitSha?: string;
  journalEntries: number; files: ManifestFile[]; skipped: Array<{ path: string; reason: string }>;
}

export function sha256File(file: string): string {
  const hash = createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.allocUnsafe(1 << 20);
    for (let n = fs.readSync(fd, buf, 0, buf.length, null); n > 0; n = fs.readSync(fd, buf, 0, buf.length, null)) hash.update(buf.subarray(0, n));
  } finally { fs.closeSync(fd); }
  return hash.digest('hex');
}

/** How many migrations this checkout knows: the number of entries in the drizzle journal. */
export function localJournalEntries(): number {
  const journal = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'src/db/migrations/meta/_journal.json'), 'utf8')) as { entries?: unknown[] };
  return journal.entries?.length ?? 0;
}

export function packageVersion(): string {
  return (JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8')) as { version?: string }).version ?? 'unknown';
}

export function gitSha(): string | undefined {
  const r = spawnSync('git', ['-C', REPO_ROOT, 'rev-parse', 'HEAD'], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : undefined;
}

export function readManifest(dir: string): Manifest {
  const file = path.join(dir, MANIFEST_FILE);
  if (!fs.existsSync(file)) throw new Error(`${dir} has no ${MANIFEST_FILE}: not a data export`);
  return JSON.parse(fs.readFileSync(file, 'utf8')) as Manifest;
}
