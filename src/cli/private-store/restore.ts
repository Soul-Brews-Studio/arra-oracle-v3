/**
 * `private-store restore` (#3436): a backup goes back only where the space has no store. It is checked, staged in
 * `<data dir>/private-restore/`, opened, and then moved in under the store's lock; the rename of the table folder is the one
 * step that makes it the store. Before that step every note goes on the list, so the job brings the store in line with the
 * documents: a backup cannot say which note was edited since.
 */
import fs from 'node:fs';
import path from 'node:path';
import { PRIVATE_COLLECTION, privateStoreCopy, underPrivateStoreLock } from '@/vector/private-store.ts';
import { listForRemoval, vectorsDue } from '@/vector/private-todo.ts';
import { privateVectorRoot } from '@/vector/private-vector-space.ts';
import { BACKUP_FILE, type BackupRecord } from './backup.ts';
import { Refused, type Context } from './context.ts';
import { copyFiles, hashFolder, sameHashes } from './copy-folder.ts';
import { printLastError, printState, workOffList } from './fill.ts';
import { notesOf, stateOf } from './store-state.ts';

const TABLE = `${PRIVATE_COLLECTION}.lance`, MODEL_RECORD = `${PRIVATE_COLLECTION}.model.json`;

function readBackup(from: string, space: string): BackupRecord {
  let record: BackupRecord;
  try { record = JSON.parse(fs.readFileSync(path.join(from, BACKUP_FILE), 'utf8')); } catch { throw new Refused('this is not a finished backup'); }
  if (record.format !== 'arra-private-store-1' || !record.files) throw new Refused('this is not a finished backup');
  if (record.space !== space) throw new Refused('the backup is of another space');
  // Exactly the listed files, each as it was: nothing added, so nothing outside the store's two names goes in.
  if (!sameHashes(record.files, hashFolder(from, (name) => name === BACKUP_FILE))) throw new Refused('the backup was changed since it was made');
  const known = Object.keys(record.files).every((file) => file === MODEL_RECORD || file.startsWith(`${TABLE}/`));
  if (!known || !Object.hasOwn(record.files, MODEL_RECORD)) throw new Refused('the backup holds other files than a store has');
  return record;
}

const hasStore = (dir: string) => fs.lstatSync(path.join(dir, TABLE), { throwIfNoEntry: false }) !== undefined;
const HAS_STORE = 'the space has a store already: a restore never writes over one (move its folder aside first)';

export async function restore(context: Context): Promise<number> {
  const { args, space, sqlite, log, counts, within } = context;
  const from = path.resolve(args.from!);
  const record = readBackup(from, space);
  const dir = path.join(privateVectorRoot(process.env), space);
  if (hasStore(dir)) throw new Refused(HAS_STORE);
  const staging = path.join(path.dirname(privateVectorRoot(process.env)), 'private-restore');
  const staged = path.join(staging, `${space}.partial`);
  const stopped = 'a restore of this space was stopped before: move private-restore/<id>.partial in the data dir away first';
  if (fs.lstatSync(staged, { throwIfNoEntry: false })) throw new Refused(stopped);
  log(`backup of ${record.rows} vectors, checked; notes in the space: ${notesOf(sqlite, space).notes}`);
  if (!args.apply) { log('dry run: nothing changed. Re-run with --apply --confirm <id>.'); return 0; }

  fs.mkdirSync(staging, { recursive: true, mode: 0o700 });
  copyFiles(from, staged, Object.keys(record.files));
  if (!sameHashes(record.files, hashFolder(staged))) throw new Refused('the staged copy does not match the backup: nothing was restored');
  const ids = await within(async () => (await privateStoreCopy(space, staged)).ids());
  if (ids.length !== record.rows) throw new Refused('the staged copy does not hold the number of rows of the backup: nothing was restored');

  await within(() => underPrivateStoreLock(space, async () => {
    if (hasStore(dir)) throw new Refused(HAS_STORE);
    const { embeddable } = notesOf(sqlite, space), live = new Set(embeddable);
    vectorsDue(sqlite, embeddable);
    listForRemoval(sqlite, space, ids.filter((id) => !live.has(id)));
    // The record first: without its table it is no store.
    fs.renameSync(path.join(staged, MODEL_RECORD), path.join(dir, MODEL_RECORD));
    if (fs.existsSync(path.join(staged, TABLE))) fs.renameSync(path.join(staged, TABLE), path.join(dir, TABLE));
  }));
  fs.rmdirSync(staged);
  log('restored; bringing it in line with the notes');
  await workOffList(context);
  const state = await stateOf(context);
  printState(state, log);
  printLastError(space, log);
  counts.restored = record.rows;
  counts.vectors = state.vectors;
  counts.waiting = state.waiting;
  const whole = state.missing.length === 0 && state.extra.length === 0 && state.waiting === 0;
  if (!whole) log('the store is restored but not yet in line: run "fill --apply", or a call with the token goes on with the list');
  return whole ? 0 : 1;
}
