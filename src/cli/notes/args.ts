/** Arguments of the `notes` commands (#3456). They delete, so an unknown or half-typed flag is an error, never ignored. */
import fs from 'node:fs';

export const USAGE = `usage: notes <command> [--data-dir <dir>] [--apply --backup <file>]   (dry run unless --apply)
  clean                                      rows other tables still hold for notes that are gone
  empty-space --space <id>                   every note of one space (the default space too must be named: --space default)
  remove --space <id> [--ids-file <file>] [<note id> ...]   these notes of that space; the file has one id per line
  strip-snippets                             the note text old search_log rows hold, in every space
  reclaim                                    VACUUM; server stopped, no --backup
--backup: a copy of the database less than 24 hours old, for example the oracle.db of "data export <dir>"`;

export const COMMANDS = ['clean', 'empty-space', 'remove', 'strip-snippets', 'reclaim'] as const;
export interface NotesArgs { command: (typeof COMMANDS)[number]; apply: boolean; backup?: string; dataDir?: string; space?: string; ids: string[] }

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
    else if (arg === '--data-dir') out.dataDir = value();
    else if (arg === '--space' && (command === 'empty-space' || command === 'remove')) out.space = value().trim();
    else if (arg === '--ids-file' && command === 'remove') idsFile = value();
    else if (command === 'remove' && !arg.startsWith('--')) out.ids.push(arg);
    else throw new Error(`unknown argument for ${command}: ${arg}\n${USAGE}`);
  }
  if ((command === 'empty-space' || command === 'remove') && !out.space) throw new Error(`${command} needs --space <id>\n${USAGE}`);
  if (idsFile) out.ids.push(...fs.readFileSync(idsFile, 'utf8').split(/\r?\n/).map((line) => line.trim()).filter(Boolean));
  out.ids = [...new Set(out.ids)];
  if (command === 'remove' && out.ids.length === 0) throw new Error(`remove needs note ids\n${USAGE}`);
  if (command === 'reclaim' && out.backup) throw new Error(`reclaim takes no --backup\n${USAGE}`);
  if (out.apply && command !== 'reclaim' && !out.backup) throw new Error(`--apply needs --backup <file>\n${USAGE}`);
  return out;
}
