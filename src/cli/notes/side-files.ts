/**
 * The files SQLite keeps beside a database (#3456): `-wal` and `-shm` in WAL mode, `-journal` in the rollback mode `notes reclaim`
 * works in. A journal that stays after a killed run holds what recovery needs, and it belongs to that one file: beside any other
 * database it is applied to that one and breaks it. So the four are moved together or not at all.
 */
import fs from 'node:fs';

export const SIDES = ['-journal', '-wal', '-shm'] as const;

export const bytes = (file: string) => fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0;
export const hasJournal = (dbPath: string) => bytes(`${dbPath}-journal`) > 0;

export const JOURNAL_NOTICE = 'a journal file is beside the database (oracle.db-journal): a run was stopped half way, or one is going on now.\n'
  + 'SQLite finishes the recovery by itself when the server starts. Do not restore a backup for this, and never move or delete the journal by hand.';
