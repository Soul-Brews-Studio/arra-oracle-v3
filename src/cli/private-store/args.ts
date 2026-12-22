/** Arguments of the `private-store` commands (#3436). An unknown or half-typed one is an error, and is never repeated: it may be a token. */

export const USAGE = `usage: private-store <command> --space <id> [--token-file <file>] [--apply --confirm <id>]   (dry run unless --apply)
  status                                   notes, vectors, how many wait, the last error
  fill                                     embed the notes that have no vector, a few at a time; may be stopped and run again
  move-old-rows [--side-file <new file>]   rows of the space in the SHARED store: copy, check the copy, then remove
  undo-move --side-file <file>             copy those rows back
  backup --to <new folder>                 copy the space's store
  restore --from <backup folder>           put a backup where the space has no store, then bring it in line with the notes
  move-old-rows and status also take --max-rows <n> (the most rows a shared collection may hold to be read whole, ${100_000})
The space's token comes from ORACLE_TENANT_TOKEN or from --token-file (closed to other users), never from an argument.
Run it with the server's own environment. Every --apply is written to ~/arra-exports/private-store-audit.jsonl`;

export const COMMANDS = ['status', 'fill', 'move-old-rows', 'undo-move', 'backup', 'restore'] as const;
export type Command = (typeof COMMANDS)[number];
export interface Args { command: Command; space: string; apply: boolean; tokenFile?: string; sideFile?: string; to?: string; from?: string; maxRows: number }

const VALUES: Record<string, readonly Command[]> = {
  '--space': COMMANDS, '--confirm': COMMANDS, '--token-file': COMMANDS,
  '--side-file': ['move-old-rows', 'undo-move'], '--to': ['backup'], '--from': ['restore'], '--max-rows': ['move-old-rows', 'status'],
};

export function parseArgs(argv: string[]): Args {
  const command = COMMANDS.find((name) => name === argv[0]);
  if (!command) throw new Error(USAGE);
  const given = new Map<string, string>();
  let apply = false;
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--apply' && command !== 'status') { apply = true; continue; }
    if (!Object.hasOwn(VALUES, arg) || !VALUES[arg]!.includes(command) || given.has(arg)) throw new Error(`${command} was given an argument it does not know\n${USAGE}`);
    const value = argv[++i];
    if (!value?.trim() || value.startsWith('--')) throw new Error(`${arg} needs a value\n${USAGE}`);
    given.set(arg, value);
  }
  const space = given.get('--space');
  // Exactly as stored: a command that changes data takes no other spelling.
  if (!space || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(space)) throw new Error(`${command} needs --space with the exact id of the space\n${USAGE}`);
  if (apply && given.get('--confirm') !== space) throw new Error(`--apply needs --confirm with the same space id, typed again\n${USAGE}`);
  const need = (flag: string) => { if (!given.has(flag)) throw new Error(`${command} needs ${flag}\n${USAGE}`); };
  if (command === 'undo-move' || (command === 'move-old-rows' && apply)) need('--side-file');
  if (command === 'backup') need('--to');
  if (command === 'restore') need('--from');
  const maxRows = Number(given.get('--max-rows') ?? 100_000);
  if (!Number.isSafeInteger(maxRows) || maxRows < 1) throw new Error(`--max-rows needs a whole number\n${USAGE}`);
  return { command, space, apply, tokenFile: given.get('--token-file'), sideFile: given.get('--side-file'), to: given.get('--to'), from: given.get('--from'), maxRows };
}
