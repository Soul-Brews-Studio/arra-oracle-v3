// The last GET /api/map3d body this database built, kept on disk beside it (Nat 2026-12-08: "api call is slow, can
// we have a cache"). The body is kept 30 minutes in memory (cached-inventory.ts), but a restarted server had nothing
// and the first visitor waited for the rebuild: ~19 s on a 530k-document index. Now a restart answers with this copy
// at once and rebuilds behind it, as it does when the 30 minutes run out.
//
// It is read before anything asks what is closed now, so its name says by which rules it was built: this KIND, and for which
// private spaces. A body of an older build (`map3d.<db>.<space>.json`, written again when that one runs again) or one from
// before a space was private has another name and is never read.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { privateSpaces } from '../middleware/private-spaces.ts';

/** Raise it when a body may no longer hold what it could hold before. */
const KIND = 2;
const rules = () => createHash('sha256').update(JSON.stringify([KIND, ...[...privateSpaces()].sort()])).digest('hex').slice(0, 12);

export function map3dDiskPath(dbFile: string, tenantId?: string): string {
  return join(dirname(dbFile), '.cache', `map3d-${rules()}.${basename(dbFile)}.${tenantId ?? 'all'}.json`);
}

/** The kept body and when it was built (the file's mtime: it is written once, when the build finishes), or null. */
export function readMap3dDisk(dbFile: string, tenantId?: string): { body: string; at: number } | null {
  try {
    const path = map3dDiskPath(dbFile, tenantId);
    const at = statSync(path).mtimeMs;
    const body = readFileSync(path, 'utf8');
    return body.startsWith('{"documents":') && body.endsWith('}') ? { body, at } : null;
  } catch {
    return null;
  }
}

/** Notes left a space: what was built before still names them. Every space's kept body goes, by whatever rules it was built; the next request builds anew. */
export function dropMap3dDisk(dbFile: string): void {
  const dir = join(dirname(dbFile), '.cache'), db = `${basename(dbFile)}.`;
  try { for (const name of readdirSync(dir)) if (/^map3d(?:-[0-9a-f]{12})?\.(.+)/.exec(name)?.[1]!.startsWith(db)) unlinkSync(join(dir, name)); } catch { /* none kept */ }
}

export const map3dKept = (dbFile: string, tenantId?: string): boolean => existsSync(map3dDiskPath(dbFile, tenantId));

/** Keep a finished build. Written beside and renamed, so a reader never sees half a file. */
export async function writeMap3dDisk(dbFile: string, tenantId: string | undefined, body: string): Promise<void> {
  const path = map3dDiskPath(dbFile, tenantId);
  try {
    mkdirSync(dirname(path), { recursive: true });
    await Bun.write(`${path}.tmp`, body);
    renameSync(`${path}.tmp`, path);
  } catch {
    // only a cache: a failed write costs the next restart its head start, nothing else
  }
}
