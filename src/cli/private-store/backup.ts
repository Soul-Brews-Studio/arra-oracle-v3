/**
 * `private-store backup` (#3436): under the store's lock, copy the folder to `<to>.partial`, open and check the copy, then
 * rename. A store's rows hold ids and vectors, and an id is made of a note's first words: the copy is as private as the store.
 */
import fs from 'node:fs';
import path from 'node:path';
import { PRIVATE_COLLECTION, privateStoreCopy, privateStoreFor, underPrivateStoreLock } from '@/vector/private-store.ts';
import { privateVectorRoot } from '@/vector/private-vector-space.ts';
import { Refused, type Context } from './context.ts';
import { copyFiles, hashFolder, sameHashes } from './copy-folder.ts';

export const BACKUP_FILE = 'backup.json';
export interface BackupRecord { format: 'arra-private-store-1'; space: string; at: string; rows: number; files: Record<string, string> }
/** For tests: runs after the files were copied, before the copy is checked. */
export interface BackupHooks { copied?(partial: string): void }

/** Below the data dir a copy would be exported, listed as a space, or lost with it. */
function newFolder(to: string): string {
  const target = path.resolve(to), parent = path.dirname(target);
  let stat: fs.Stats;
  try { stat = fs.statSync(parent); } catch { throw new Refused('the folder to put the backup in does not exist'); }
  if (!stat.isDirectory() || (stat.mode & 0o077) !== 0) throw new Refused('the folder to put the backup in must be closed to other users (chmod 700)');
  const data = fs.realpathSync.native(path.dirname(privateVectorRoot(process.env)));
  const real = path.join(fs.realpathSync.native(parent), path.basename(target));
  if (real === data || real.startsWith(data + path.sep)) throw new Refused('a backup does not go inside the data dir');
  for (const taken of [real, `${real}.partial`]) {
    if (fs.lstatSync(taken, { throwIfNoEntry: false })) throw new Refused('the backup folder (or its .partial) is there already: name a new one');
  }
  return real;
}

export async function backup({ args, space, log, counts, within }: Context, hooks: BackupHooks = {}): Promise<number> {
  const target = newFolder(args.to!);
  const rows = await within(async () => (await privateStoreFor(space)).count());
  log(`vectors in the store: ${rows}`);
  if (!args.apply) { log('dry run: nothing changed. Re-run with --apply --confirm <id>.'); return 0; }
  const partial = `${target}.partial`;
  await within(() => underPrivateStoreLock(space, async (dir) => {
    const files = hashFolder(dir);
    const ids = (await (await privateStoreFor(space)).ids()).sort();
    copyFiles(dir, partial, Object.keys(files));
    hooks.copied?.(partial);
    const bad = new Refused('the copy does not match the store: it is left as .partial and is not a backup');
    if (!sameHashes(files, hashFolder(partial))) throw bad;
    const copy = await (await privateStoreCopy(space, partial)).ids();
    if (JSON.stringify(copy.sort()) !== JSON.stringify(ids)) throw bad;
    const record: BackupRecord = { format: 'arra-private-store-1', space, at: new Date().toISOString(), rows: ids.length, files };
    fs.writeFileSync(path.join(partial, BACKUP_FILE), JSON.stringify(record), { mode: 0o600, flag: 'wx' });
    // A rename would take the place of an empty folder.
    if (fs.lstatSync(target, { throwIfNoEntry: false })) throw new Refused('the backup folder appeared meanwhile');
    fs.renameSync(partial, target);
    counts.vectors = ids.length;
    log(`backup written and checked: ${ids.length} vectors, ${Object.keys(files).length} files of ${PRIVATE_COLLECTION}`);
  }));
  return 0;
}
