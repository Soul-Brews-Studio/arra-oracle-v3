/**
 * What `notes undo-move` puts aside with the present database: how many notes, threads, traces and marks were stored since the backup of that move, and how
 * many notes that were there already say something else now. A person decides on these lines, so the dry run says them, and the answer says them again. Numbers only.
 * Reads only.
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { lookInto } from '@/cli/commands/vectors-dry-run.ts';
import { hashOfWords } from '@/indexer/note-words.ts';
import { withoutExpansions } from '@/search/acronyms.ts';
import { LIST, type BackupList } from './backup.ts';
import { hasTable } from './distilled.ts';
import { journalLengths, readJournal } from './journal.ts';
import { sha256File } from './private-files.ts';

const MADE = [['note row(s)', 'oracle_documents', 'id'], ['thread(s)', 'forum_threads', 'id'], ['message(s)', 'forum_messages', 'id'], ['trace(s)', 'trace_log', 'trace_id']] as const;
const MARKED = 'SELECT id FROM oracle_documents WHERE superseded_by IS NOT NULL OR superseded_at IS NOT NULL';
/** Notes in the private spaces' own folders. An older build, to which an undo is the way back, does not look there. */
const ALL = 'SELECT id FROM oracle_documents', OWN = `${ALL} WHERE instr(source_file, 'ψ/tenants/') = 1`;

/** By space. */
const say = (spaces: string[]) => [...new Set(spaces)].sort().map((space) => `${space} ${spaces.filter((one) => one === space).length}`).join(', ') || 'none';

/** What each note says. An index run writes a time and a line of long forms anew, and the move another file name and space: none of these is a change. */
function notesOf(db: Database): Map<string, { space: string; words: string; tier: string }> {
  const words = new Map<string, string>();
  for (const [id, text] of db.query('SELECT id, content FROM oracle_fts').values() as Array<[string, string | null]>) words.set(id, `${words.get(id) ?? ''} ${hashOfWords(withoutExpansions(text ?? ''))}`);
  const rows = db.query("SELECT id, lower(COALESCE(tenant_id, 'default')), type, concepts, tier FROM oracle_documents").values() as string[][];
  return new Map(rows.map(([id, space, type, concepts, tier]) => [id!, { space: space!, words: JSON.stringify([words.get(id!), type, concepts]), tier: tier! }]));
}

/** Files that move took home which are not the copy it made any more. The old one comes back, and the changed one stays beside it. */
function changedFiles(root: string, list: BackupList): string[] {
  const took = new Set(list.files.map((file) => file.from));
  return Object.keys(journalLengths(root)).flatMap((space) => readJournal(root, space, list.journal?.[space])
    .filter((entry) => { const to = path.join(root, entry.to); return took.has(entry.from) && fs.existsSync(to) && sha256File(to) !== (entry.copy ?? entry.sha256); }).map(() => space));
}

export function storedSince({ root, dbPath, backup }: { root: string; dbPath: string; backup: string }): string[] {
  const file = path.join(backup, LIST), list = JSON.parse(fs.readFileSync(file, 'utf-8')) as BackupList;
  const at = list.at ?? fs.statSync(file).mtime.toISOString(); // the time of its list, in one of an earlier build
  const edited = changedFiles(root, list);
  const files = `Moved files edited since then: ${say(edited)}.${edited.length ? ' An edited one stays in the folder of its space, and the old one comes back under its old name.' : ''}`;
  try {
    return lookInto(dbPath, (now) => lookInto(path.join(backup, 'oracle.db'), (then) => {
      /** Of the present database's ids, the ones the saved one does not have. `before`: what is asked there, when it is another question. */
      const made = (sql: string, table: string, before = sql) => {
        if (!hasTable(now, table)) return 0;
        const known = new Set(hasTable(then, table) ? then.query(before).values().map(([id]) => id) : []);
        return now.query(sql).values().filter(([id]) => !known.has(id)).length;
      };
      const counts = [...MADE.map(([what, table, id]) => `${made(`SELECT ${id} FROM ${table}`, table)} ${what}`), `${made(MARKED, 'oracle_documents')} mark(s) as replaced`], own = made(OWN, 'oracle_documents', ALL);
      const before = notesOf(then), both = [...notesOf(now)].flatMap(([id, note]) => (before.has(id) ? [{ ...note, old: before.get(id)! }] : []));
      const changed = (what: 'words' | 'tier') => say(both.filter((note) => note[what] !== note.old[what]).map((note) => note.space));
      return [
        `An undo puts the present database aside, with everything stored since the backup of ${at}: ${counts.join(', ')}. An index run of this build brings back what has a file; the rest is only in the database that was put aside.${
          own ? ` An older build does not read ψ/tenants/: ${own} of these notes (private spaces) are found again only when this build is back and runs the index for their space.` : ''}`,
        `Changed since then in notes that were there already, an undo brings their old state back: words, concepts or type: ${changed('words')}; tier: ${changed('tier')}.`,
        files,
      ];
    }));
  } catch (error) {
    return [`The present database cannot be read (${error instanceof Error ? error.message : String(error)}): nobody can say what was stored in it since the backup of ${at}. It is put aside as it is.`, files];
  }
}
