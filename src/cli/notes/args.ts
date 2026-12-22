/** Arguments of the `notes` commands (#3456). They delete, so an unknown or half-typed flag is an error, never ignored. */
import fs from 'node:fs';

export const USAGE = `usage: notes <command> [--data-dir <dir>] [--apply --backup <export dir>]   (dry run unless --apply; --apply needs --data-dir)
  clean                                      rows other tables still hold for notes that are gone
  empty-space --space <id>                   every note of one space (the default space too must be named: --space default)
  remove --space <id> [--ids-file <file>] [<note id> ...]   these notes of that space; the file has one id per line
      both take the exact space id, and --apply needs it typed again: --confirm <id>
      files are not removed: a note whose file is still in a vault comes back with the next index run.
      To remove it for good, remove the file or keep it out of the index.
  strip-snippets                             the note text old search_log rows hold, in every space
  reclaim                                    VACUUM; server stopped, no --backup
  restore --from <export dir>                put a backup back; server stopped. EVERY space goes back to the time of the backup
--backup: a "data export" of this data dir, less than 24 hours old
Every --apply, also a refused one, is written to ~/arra-exports/notes-audit.jsonl`;

export const COMMANDS = ['clean', 'empty-space', 'remove', 'strip-snippets', 'reclaim', 'restore'] as const;
export interface NotesArgs { command: (typeof COMMANDS)[number]; apply: boolean; backup?: string; from?: string; dataDir?: string; space?: string; confirm?: string; ids: string[] }

export function parseNotesArgs(args: string[]): NotesArgs {
  const command = COMMANDS.find((name) => name === args[0]);
  if (!command) throw new Error(USAGE);
  const out: NotesArgs = { command, apply: false, ids: [] };
  let idsFile: string | undefined;
  for (let i = 1; i < args.length; i++) {
    const arg = args[i]!;
    const value = () => {
      const next = args[++i];
      if (!next?.trim() || next.startsWith('--')) throw new Error(`${arg} needs a value\n${USAGE}`);
      return next;
    };
    if (arg === '--apply') out.apply = true;
    else if (arg === '--backup') out.backup = value();
    else if (arg === '--from' && command === 'restore') out.from = value();
    else if (arg === '--data-dir') out.dataDir = value();
    else if (arg === '--space' && (command === 'empty-space' || command === 'remove')) out.space = value();
    else if (arg === '--confirm' && (command === 'empty-space' || command === 'remove')) out.confirm = value();
    else if (arg === '--ids-file' && command === 'remove') idsFile = value();
    else if (command === 'remove' && !arg.startsWith('--')) out.ids.push(arg);
    else throw new Error(`${command} was given an argument it does not know\n${USAGE}`); // not repeated: it may be a note id
  }
  if ((command === 'empty-space' || command === 'remove') && !out.space) throw new Error(`${command} needs --space <id>\n${USAGE}`);
  if (idsFile) out.ids.push(...fs.readFileSync(idsFile, 'utf8').split(/\r?\n/).map((line) => line.trim()).filter(Boolean));
  out.ids = [...new Set(out.ids)];
  if (command === 'remove' && out.ids.length === 0) throw new Error(`remove needs note ids\n${USAGE}`);
  if (command === 'reclaim' && out.backup) throw new Error(`reclaim takes no --backup\n${USAGE}`);
  if (command === 'restore' && (!out.from || out.backup)) throw new Error(`restore needs --from <export dir>, and takes no --backup\n${USAGE}`);
  if (out.apply && command !== 'reclaim' && command !== 'restore' && !out.backup) throw new Error(`--apply needs --backup <export dir>\n${USAGE}`);
  if (out.apply && out.space !== out.confirm) throw new Error(`--apply needs --confirm with the same space id as --space, typed again\n${USAGE}`);
  return out;
}
