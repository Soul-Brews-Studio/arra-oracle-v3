/**
 * Notes were removed: the 3D map kept for their space still names them (#3456). This drops the file on disk
 * (src/db/map3d-disk.ts) and tells this process's own copies (src/db/cached-inventory.ts, the map3d handler). A server that is
 * another process sees that the file is gone and drops its copy too. Call it with the removal committed; inside an outer
 * transaction it waits for that one to end. It never throws: a map that could not be dropped must not undo a removal.
 */
import type { Database } from 'bun:sqlite';
import { rmSync } from 'node:fs';
import { map3dDiskPath } from './map3d-disk.ts';

type Listener = (dbFile: string, tenantId: string | undefined) => void;
const listeners = new Set<Listener>();
export const onMap3dStale = (listener: Listener): void => { listeners.add(listener); };

function drop(dbFile: string, tenants: string[]): void {
  for (const tenant of [...new Set(tenants), undefined]) { // undefined: the map of the whole index
    try {
      for (const listener of listeners) listener(dbFile, tenant);
      rmSync(map3dDiskPath(dbFile, tenant), { force: true });
    } catch (error) {
      console.warn(`[map3d] a kept map of removed notes could not be dropped (${(error as { code?: string }).code ?? 'error'})`);
    }
  }
}

export function map3dStale(sqlite: Database, tenants: string[]): void {
  const file = sqlite.filename;
  if (!file || file === ':memory:' || tenants.length === 0) return;
  // A bun:sqlite transaction is synchronous, so a microtask runs after the outer one has committed.
  if (sqlite.inTransaction) queueMicrotask(() => drop(file, tenants)); else drop(file, tenants);
}
