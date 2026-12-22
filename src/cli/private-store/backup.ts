/**
 * `private-store backup` (#3436): under the store's lock, copy the folder to `<to>.partial`, open and check the copy, then
 * rename. A store's rows hold ids and vectors, and an id is made of a note's first words: the copy is as private as the store.
 */
import fs from 'node:fs';
import path from 'node:path';
import { PRIVATE_COLLECTION, privateStoreCopy, privateStoreFor, underPrivateStoreLock } from '@/vector/private-store.ts';
import { Refused, type Context } from './context.ts';
import { copyFiles, hashFolder, sameHashes } from './copy-folder.ts';
import { closedPlace } from './place.ts';

export const BACKUP_FILE = 'backup.json';
export interface BackupRecord { format: 'arra-private-store-1'; space: string; at: string; rows: number; files: Record<string, string> }
/** For tests: runs after the files were copied, before the copy is checked. */
export interface BackupHooks { copied?(partial: string): void }

/** A new folder, where a backup may lie. */
function newFolder(to: string): string {
  const real = closedPlace(to, 'a backup');
  for (const taken of [real, `${real}.partial`]) {
    if (fs.lstatSync(taken, { throwIfNoEntry: false })) throw new Refused('the backup folder (or its .partial) is there already: name a new one');
  }
  return real;
}

/** Only what a restore takes: the model record and the table. */
const ofStore = (file: string): boolean => file === `${PRIVATE_COLLECTION}.model.json` || file.startsWith(`${PRIVATE_COLLECTION}.lance/`);
const flush = (at: string): void => {
  const fd = fs.openSync(at, 'r');
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
};

export async function backup({ args, space, log, counts, within }: Context, hooks: BackupHooks = {}): Promise<number> {
  const target = newFolder(args.to!);
  const rows = await within(async () => (await privateStoreFor(space)).count());
  log(`vectors in the store: ${rows}`);
  if (!args.apply) { log('dry run: nothing changed. Re-run with --apply --confirm <id>.'); return 0; }
  const partial = `${target}.partial`;
  await within(() => underPrivateStoreLock(space, async (dir) => {
    const files = Object.fromEntries(Object.entries(hashFolder(dir)).filter(([file]) => ofStore(file)));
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
    // Everything is on the disk before the folder gets its name, and the name before the run says it is done.
    for (const at of [BACKUP_FILE, ...Object.keys(files), ...Object.keys(files).map((file) => path.dirname(file)), '.']) flush(path.join(partial, at));
    fs.renameSync(partial, target);
    flush(path.dirname(target));
    counts.vectors = ids.length;
    log(`backup written and checked: ${ids.length} vectors, ${Object.keys(files).length} files of ${PRIVATE_COLLECTION}`);
  }));
  return 0;
}
