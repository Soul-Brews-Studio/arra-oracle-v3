// The last GET /api/map3d body this database built, kept on disk beside it (Nat 2026-12-08: "api call is slow, can
// we have a cache"). The body is kept 30 minutes in memory (cached-inventory.ts), but a restarted server had nothing
// and the first visitor waited for the rebuild: ~19 s on a 530k-document index. Now a restart answers with this copy
// at once and rebuilds behind it, as it does when the 30 minutes run out.
import { mkdirSync, readFileSync, renameSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

export function map3dDiskPath(dbFile: string, tenantId?: string): string {
  return join(dirname(dbFile), '.cache', `map3d.${basename(dbFile)}.${tenantId ?? 'all'}.json`);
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
