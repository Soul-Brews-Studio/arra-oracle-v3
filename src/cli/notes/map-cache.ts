/**
 * The 3D map's kept bodies, `<data dir>/.cache/map3d.<db file>.<space>.json` (src/db/map3d-disk.ts, #3456): id, title and source
 * path of every note drawn. A body that names a removed note goes as a whole file and the server builds a new one. A removal
 * drops the file of its own space already (src/db/map3d-stale.ts); this also counts, and finds files left from before that. A
 * running server drops its copy when it sees the file gone, but a build already under way there can still write old names.
 * `finishing` is the space a command empties or removes from: its files also count when they name notes that are gone already, so
 * a second run finishes what a first one could not remove.
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { map3dDiskPath } from '@/db/map3d-disk.ts';
import { goneNotes, type Log, type Picker, type TableCount } from './counts.ts';

export const MAP_CACHE = 'map cache entries (file removed)';
export const MAP_CACHE_UNREADABLE = 'map cache file that cannot be read (removed)';
interface CacheFile extends TableCount { file: string }

/** Every kept body of this database that names a picked note, or that cannot be read. `.tmp` is a write that never finished. */
function holding(sqlite: Database, dbPath: string, pick: Picker, finishing?: string): CacheFile[] {
  const [dir, name] = [path.dirname(map3dDiskPath(dbPath, 'x')), path.basename(map3dDiskPath(dbPath, 'x'))];
  const prefix = name.slice(0, -'x.json'.length);
  if (!fs.existsSync(dir)) return [];
  const out: CacheFile[] = [];
  for (const entry of fs.readdirSync(dir).sort()) {
    const space = entry.startsWith(prefix) ? /^(.+)\.json(\.tmp)?$/.exec(entry.slice(prefix.length))?.[1] : undefined;
    if (!space) continue;
    const file = path.join(dir, entry);
    let ids: string[];
    try {
      ids = (JSON.parse(fs.readFileSync(file, 'utf8')) as { documents: Array<{ id: unknown }> }).documents.map((note) => String(note.id));
    } catch { out.push({ table: MAP_CACHE_UNREADABLE, space, rows: 1, file }); continue; }
    const drawn = [...new Set(ids)], picked = pick.among(sqlite, drawn);
    if (finishing !== undefined && (space === finishing || space === 'all')) for (const id of goneNotes().among(sqlite, drawn)) picked.add(id);
    if (picked.size > 0) out.push({ table: MAP_CACHE, space, rows: ids.filter((id) => picked.has(id)).length, file });
  }
  return out;
}

export const countMapCache = (sqlite: Database, dbPath: string, pick: Picker, finishing?: string): TableCount[] =>
  holding(sqlite, dbPath, pick, finishing).map(({ table, space, rows }) => ({ table, space, rows }));

/** Call it after the notes are gone, so a server that builds again at once builds without them. A file that stays is said, not thrown. */
export function dropMapCache(sqlite: Database, dbPath: string, pick: Picker, log: Log, finishing?: string): void {
  for (const { file } of holding(sqlite, dbPath, pick, finishing)) {
    try { fs.rmSync(file, { force: true }); } catch (error) { // force: a server may have removed it first
      log(`the notes are gone from the database, but a map file with their titles could not be removed (${(error as { code?: string }).code ?? 'unknown'}): ${file}`);
      log('  make it removable, then run the same command again with a new backup, or "notes clean": either one finishes this');
    }
  }
}
