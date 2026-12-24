/**
 * `notes move-private-files [--data-dir <dir>] [--vault-dir <dir>] [--names] [--apply --backup <dir> --full-backup <dir>]`: notes of private spaces that lie in a shared
 * folder go to the space's own folder (src/cli/notes/). A dry run (default) prints counts and note ids, never a
 * title, and writes nothing; `--names` lists the paths of what is left (a path can hold words of a note).
 * `notes undo-move --backup <dir>` puts back what that move changed (undo-move.ts).
 * Both change something only with `--full-backup`: the folder of a backup of the whole server, made before and read back here (full-backup.ts). A dry run reads it too.
 * `--data-dir` runs on a copy: its own oracle.db and its own ψ, never the ones the environment names. Notes an older
 * build wrote into a project's vault repo are looked up there; `--vault-dir` names it when the settings do not (for a copy: a copy of it).
 */
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { MOVE_JOURNAL } from '@/indexer/moved-files.ts';
import { idInFile } from '@/indexer/file-evidence.ts';
import { readHead } from '@/indexer/note-head.ts';
import { whoseFile } from '@/indexer/whose-file.ts';
import type { ClosedBy } from '@/cli/notes/closed-by.ts';
import type { MovePlan } from '@/cli/notes/private-files.ts';
import { scratchDir } from '@/cli/scratch-dir.ts';
import { quoted, withEnv } from '@/cli/shell-line.ts';

const USAGE = 'usage: notes move-private-files [--data-dir <dir>] [--vault-dir <dir>] [--names] [--full-backup <dir>] [--apply --backup <new dir>]  (dry run unless --apply, which needs both folders; needs ORACLE_PRIVATE_SPACES)\n       notes undo-move --backup <dir of that move> [--data-dir <dir>] [--vault-dir <dir>] [--full-backup <dir>] [--apply]\n       Several moves are undone one by one, the newest first, each with its own backup.\n       <a command that prints the master token> | notes give-back <file as the dry run lists it> [--undo] [--apply] [--data-dir <dir>] [--vault-dir <dir>]';
const FLAGS = new Set(['--data-dir', '--vault-dir', '--backup', '--full-backup', '--apply', '--names']);

interface Options { dataDir?: string; vaultDir?: string; backup?: string; fullBackup?: string; apply: boolean; names: boolean }

function parse(args: string[]): Options | null {
  const out: Options = { apply: false, names: false };
  for (let i = 0; i < args.length; i += 1) {
    if (!FLAGS.has(args[i]!)) return null;
    if (args[i] === '--apply' || args[i] === '--names') { out[args[i] === '--apply' ? 'apply' : 'names'] = true; continue; }
    const value = args[i + 1];
    if (!value || value.startsWith('--')) return null;
    out[({ '--backup': 'backup', '--full-backup': 'fullBackup', '--data-dir': 'dataDir', '--vault-dir': 'vaultDir' } as const)[args[i] as '--backup']] = path.resolve(value);
    i += 1;
  }
  return out;
}

export async function notesCommand(args: string[]): Promise<number> {
  if (args[0] === 'give-back') return (await import('./notes-give-back.ts')).giveBackCommand(args.slice(1));
  const undo = args[0] === 'undo-move';
  const opts = undo || args[0] === 'move-private-files' ? parse(args.slice(1)) : null;
  if (!opts || (undo && (!opts.backup || opts.names))) { console.error(USAGE); return 1; }
  if (opts.apply && !opts.backup) { console.error(`--apply needs --backup <new dir>\n${USAGE}`); return 1; }
  if (opts.apply && !opts.fullBackup) { console.error(`--apply needs --full-backup <dir>: a backup of the whole server, made before (docs/private-spaces.md, step 1)\n${USAGE}`); return 1; }
  const { privateSpaces } = await import('@/middleware/private-spaces.ts');
  if (privateSpaces().size === 0) { console.error('No private space is set (ORACLE_PRIVATE_SPACES is empty): nothing to move.'); return 1; }

  let root: string, dbPath: string;
  if (opts.dataDir) {
    root = opts.dataDir; dbPath = path.join(root, 'oracle.db');
    // A database that is a link, or a copy whose ψ is still a link to the real one would move the real files.
    try {
      if (fs.existsSync(dbPath) && fs.lstatSync(dbPath).isSymbolicLink()) { console.error('The oracle.db of that data dir is a link: copy it, or run without --data-dir'); return 1; }
      if (!`${fs.realpathSync(path.join(root, 'ψ'))}${path.sep}`.startsWith(fs.realpathSync(root) + path.sep)) { console.error('The ψ of that data dir is a link out of it: copy the notes too, or run without --data-dir'); return 1; }
    } catch { console.error('That data dir has no ψ'); return 1; }
  } else {
    const config = await import('@/config.ts');
    root = config.REPO_ROOT; dbPath = config.DB_PATH;
  }
  if (!undo && !fs.existsSync(dbPath)) { console.error('No database there'); return 1; } // an undo puts one there
  const full = opts.fullBackup ? await import('@/cli/notes/full-backup.ts') : null; // a dry run looks into it too when it is named
  if (full) {
    try { for (const line of full.readFullBackup(opts.fullBackup!, { root, dbPath })) console.log(line); } catch (error) { console.error(error instanceof Error ? error.message : String(error)); return 1; }
  }
  if (undo) {
    const { undoMove } = await import('@/cli/notes/undo-move.ts');
    const { storedSince } = await import('@/cli/notes/undo-loses.ts'); // before the undo: from there to its answer nothing waits, so a run that did it says so
    try {
      const none = fs.existsSync(dbPath) ? '' : ` There is no database at ${dbPath} now.`;
      const done = undoMove({ root, dbPath, backup: opts.backup!, vaultDir: opts.vaultDir, apply: opts.apply });
      const aside = opts.apply ? path.join(done.replaced!, 'oracle.db') : dbPath; // after the undo the present one is another
      if (!none) for (const line of storedSince({ root, dbPath: aside, backup: opts.backup! })) console.log(line);
      if (done.unasked) console.log(`The database that was there cannot be opened (${done.unasked}). It was put aside as it is, and nobody could be asked whether something has it open: stop the server first, before you start it on the one that was put back.`);
      console.log(opts.apply
        ? `Put back: the database, ${done.files} file(s) under their old names, ${done.lists} tier list(s). What they replaced is in ${done.replaced}. Notes stored or changed after the move are only in that database. Vectors the move removed are not in the backup: the next vector index run makes those of the notes that have a row again.`
        : `The backup is complete and unchanged. --apply would put back the database, ${done.files} file(s) and ${done.lists} tier list(s) (a person runs this, not an agent). Stop the server first.${none}`);
      return 0;
    } catch (error) { console.error(error instanceof Error ? error.message : String(error)); return 1; }
  }

  const { planMove } = await import('@/cli/notes/private-files.ts');
  const { vaultOf } = await import('@/vault/vault-of.ts');
  const { findVectors } = await import('@/cli/notes/vector-clean.ts');
  const { idsOf, ownVectorFiles, vectorFilesIn, vectorsIn } = await import('@/cli/notes/vector-files.ts');
  const { removeVectors } = await import('@/cli/notes/vector-step.ts');
  const { openDryRunDb } = await import('./vectors-dry-run.ts');
  const scratch = opts.apply ? null : scratchDir('arra-notes-dry-'); // `--apply` has none: a signal stops it at once, and the same command finishes it
  const { letGo, openAlone } = await import('@/cli/notes/hold-db.ts');
  let sqlite: Database | null = null;
  try {
    sqlite = scratch ? openDryRunDb(dbPath, scratch.dir, Database) : openAlone(dbPath);
    const vaultRoot = opts.vaultDir ?? (opts.dataDir ? null : vaultOf(sqlite));
    const plan = planMove(sqlite, { root, vaultRoot });
    report(plan, opts.names);
    const files = opts.dataDir ? vectorFilesIn(root) : await ownVectorFiles();
    const going = [...plan.stale, ...plan.rowsOnly.map((row) => row.id), ...plan.files.flatMap((file) => [...file.copies, ...file.give])];
    const vectors = await findVectors(sqlite, root, files, going, scratch ? (file) => openDryRunDb(file, fs.mkdtempSync(path.join(scratch.dir, 'vectors-')), Database) : undefined);
    console.log(`Vectors with text of a private note to remove from the vector stores: ${vectorsIn(vectors)}${vectors.length ? ` (${vectors.map(({ collection, ids }) => `${collection} ${ids.length}`).join(', ')})` : ''}`);
    if (full) for (const line of full.holdsVectors(opts.fullBackup!, opts.dataDir ?? (await import('@/config.ts')).ORACLE_DATA_DIR, vectors)) console.log(line);
    if (!opts.apply) {
      sayClosedBy((await import('@/cli/notes/closed-by.ts')).closedBy(sqlite, { root, vaultRoot }));
      sayWayOut(plan, root);
      const only = (await import('@/cli/notes/without-file.ts')).withoutFile(sqlite, root, vaultRoot);
      if (only.length) console.log(`Notes with no file here: ${only.map(({ space, n }) => `${space} ${n}`).join(', ')}. An index built again from the files does not have them. For a note that was stored without a file oracle.db is the only copy (docs/rebuild-from-files.md)`);
      console.log('Dry run: nothing was changed. Re-run with --apply --backup <new dir> --full-backup <dir> (a person runs this, not an agent). Stop the server first.');
      return 0;
    }
    const { movePrivateFiles } = await import('@/cli/notes/move-private.ts');
    const done = movePrivateFiles({ sqlite, dbPath, root, plan, backup: opts.backup!, vectors: [...idsOf(vectors)] });
    console.log(`Moved ${done.moved} file(s), ${done.rows} row(s) updated, ${done.given} distilled note(s) handed to their space, ${done.copies} copy row(s) of other spaces removed, ${done.overrides} tier entry(ies)${done.finished ? `, ${done.finished} move(s) of an earlier run finished` : ''}${done.edited ? `, ${done.edited} file(s) edited meanwhile: the edit is kept beside the note` : ''}${done.left ? `, ${done.left} file(s) that nothing says are the note's stay under its old name` : ''}. Backup checked: the database and every file.`);
    sayWayOut(plan, root);
    if (done.failed.length) console.error(`NOT FINISHED: ${done.failed.length} file(s) could not be moved, the others were${opts.names ? `:\n${done.failed.map((name) => `  ${name}`).join('\n')}\n` : ' (--names lists them). '}Put the cause right, then run: ${onceMore(opts)}`);
    letGo(sqlite); sqlite = null; // the vector stores are opened beside the database, not under its lock
    return Math.max(done.failed.length ? 1 : 0, await removeVectors(dbPath, root, files, onceMore(opts), opts.dataDir && onceMore(opts, true)));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  } finally {
    sqlite?.close();
    scratch?.away();
  }
}

/** The command of this move once more, whole, with a new folder for its own backup. `asServer`: on that data dir as the server on it runs it. */
function onceMore({ dataDir, vaultDir, backup, fullBackup }: Options, asServer = false): string {
  let next = 2;
  while (fs.existsSync(`${backup}-${next}`)) next += 1;
  const dirs = Object.entries({ '--data-dir': asServer ? undefined : dataDir, '--vault-dir': vaultDir, '--backup': `${backup}-${next}`, '--full-backup': fullBackup });
  const command = ['bun run src/cli/index.ts notes move-private-files --apply', ...dirs.flatMap(([flag, dir]) => (dir ? [`${flag} ${quoted(dir)}`] : []))].join(' ');
  if (!asServer) return command;
  const other = ['ORACLE_DB_PATH', 'DATABASE_URL'].filter((name) => process.env[name]).map((name) => `-u ${name} `).join(''); // they would name another database
  return `${other && `env ${other}`}${withEnv({ ORACLE_DATA_DIR: dataDir, ORACLE_REPO_ROOT: dataDir }, command)}`;
}

/** One line for each private space, also for none. Numbers only. */
export function sayClosedBy(all: ClosedBy[]): void {
  for (const c of all) console.log(`Closed now ${c.space ? `because of ${c.space}` : 'with no space certain'}: ${c.files} file name(s), ${c.others} of them with a row of another space: ${c.tools} a tool's row names, ${c.runs} an index run read, ${c.ground} in its folder or project, ${c.rest} by a trace, an id or the words`);
}

/** The last word on what was left. Such a file is closed by its row only, and a new database has no such row. */
function sayWayOut(plan: MovePlan, root: string): void {
  const files = plan.left.filter((file) => fs.existsSync(path.resolve(root, file)) && whoseFile(file, readHead(path.resolve(root, file))).space === null), silent = files.length;
  const withId = files.filter((file) => idInFile(path.resolve(root, file)) !== null).length;
  if (silent) console.log(`${silent} file(s) that stay (\`left\`, \`unsure\`) do not say whose they are. Only the database keeps them closed: an index built again from the files opens them to the default space. If one is a private space's, type \`arra_space: <space>\` and \`arra_private: true\` into its head now (between two lines \`---\` at its top) and run the move again: it takes the file with the note that is stored on it. One with no note on it is closed to everybody else then, and the next index run for that space prints the mv that brings it home`);
  if (withId) console.log(`${withId} of them have the \`arra_id:\` of a note in the head. In a page of your own that line was copied with something else: take it out and index again, and the page is open when it has none of the note's words`);
}

function report(plan: MovePlan, names: boolean): void {
  for (const c of plan.counts) {
    console.log(`${c.space}: ${c.notes} note file(s), ${c.traces} trace file(s) and ${c.distilled} file(s) of distilled notes to move from a shared folder; copy rows of other spaces to remove: ${c.copies}; entries in the shared tier list: ${c.overrides}; moves of an earlier run to finish: ${c.finish}`);
    console.log(`${c.space}: left where they are: ${c.unsure} whose owner is not certain, ${c.vault} in a project's vault (the repo is not here: name it with --vault-dir), ${c.indexed} only an index run named, ${c.outside} behind a link that leads out of the notes folder, ${c.missing} not on disk, ${c.back} there again under the old name of a moved file${c.same ? ` (${c.same} an exact old copy: remove it by hand)` : ''}`);
  }
  const { give, unsure } = plan.distilled;
  if (give.length) console.log(`${give.length} note(s) distilled from a trace of a private space lie in the default space and go to the trace's space:\n${give.map((id) => `  ${id}`).join('\n')}`);
  if (unsure.length) console.log(`LEFT, CLOSED TO EVERYBODY: ${unsure.length} distilled note(s) whose space is not certain:\n${unsure.map((id) => `  ${id}`).join('\n')}`);
  if (plan.alike.length) console.log(`LEFT, CLOSED TO EVERYBODY: ${plan.alike.length} row(s) of other spaces have the id or the path of a private note, and other words or none to compare:\n${plan.alike.map((id) => `  ${id}`).join('\n')}`);
  if (plan.quotes.length) console.log(`LEFT, READABLE OUTSIDE: ${plan.quotes.length} row(s) with a source of their own have some words of a private note. It may be a public page the note quotes: look at them by hand:\n${plan.quotes.map((id) => `  ${id}`).join('\n')}`);
  if (plan.quotingFiles.length) console.log(`LEFT, READABLE OUTSIDE: ${plan.quotingFiles.length} file(s) in a shared folder that no row names have some words of a private note: look at them by hand${names ? `:\n${plan.quotingFiles.map((file) => `  ${file}`).join('\n')}` : ' (--names lists them)'}`);
  if (plan.handoffs.length) console.log(`LEFT, CLOSED TO EVERYBODY: ${plan.handoffs.length} old handoff(s) in a shared inbox. Nothing says which space wrote them, so none is moved: look at them by hand, and give one that is open a name with a date two days ahead`);
  if (plan.lostTraces.length) console.log(`LEFT, CLOSED TO EVERYBODY: ${plan.lostTraces.length} learning file(s) of a trace that no trace names any more: the same${names ? `:\n${plan.lostTraces.map((file) => `  ${file}`).join('\n')}` : ' (--names lists them)'}`);
  if (names) for (const file of plan.handoffs) { const { mtime, size } = fs.statSync(file); console.log(`handoff: ${mtime.toISOString().slice(0, 10)}  ${size} bytes  ${file}`); }
  // Names of the default space's own notes, for its owner: on his screen, or when he asks. A log gets the number.
  if (plan.openFirst.length) console.log(`OPEN, LOOK BEFORE YOU MOVE ANYTHING: ${plan.openFirst.length} file(s) in a shared folder that a run for a private space read too. The default space had them in its index first, so they stay its own${names || process.stdout.isTTY ? `:\n${plan.openFirst.map((file) => `  ${file}`).join('\n')}` : ' (--names lists them)'}`);
  if (plan.unproved.length) console.log(`LEFT, CLOSED FOR THE DEFAULT SPACE TOO: ${plan.unproved.length} file(s) that may be the default space's own notes. An old index row of a private space names the same file, and after an edit (or because the row was only pointed at the file) nothing proves whose it is, so nobody but that private space reads it. Look into each; one that is the default space's is given back with \`notes give-back <file>\`${names || process.stdout.isTTY ? `:\n${plan.unproved.map((file) => `  ${file}`).join('\n')}` : ' (--names lists them)'}`);
  const all = names || process.stdout.isTTY;
  console.log(`CLOSED BY A PRIVATE TOOL'S ROW: ${plan.named.length} file(s) in a shared folder that the default space had a row on before a tool of a private space stored one. Whose they are the server cannot prove, so nobody but that private space reads them. Look into each; one that is the default space's is given back with \`notes give-back <file>\`${!plan.named.length ? '' : all ? `:\n${plan.named.map((file) => `  ${file}`).join('\n')}` : ' (--names lists them)'}`);
  const back = plan.givenBack;
  if (back.open || back.closed) console.log(`${back.open} file(s) given back to the default space are open; ${back.closed} given back ${back.closed === 1 ? 'is' : 'are'} CLOSED all the same: gone, moved, or a private space has a claim now`);
  if (back.broken) console.log(`THE LIST OF FILES GIVEN BACK CANNOT BE READ${back.broken < 0 ? '' : ` WHOLE (${back.broken} entry(ies))`}: what cannot be read counts as not given back, and the files stay closed`);
  if (plan.openElsewhere) console.log(`${plan.openElsewhere} more such file(s) are the first of another named space`);
  if (plan.unowned) console.log(`${plan.unowned} learning file(s) in the shared folder that no row and no trace names: left`);
  for (const c of plan.counts) if (c.unread) console.log(`${c.space}: ${c.unread} line(s) of ψ/tenants/${c.space}/${MOVE_JOURNAL} cannot be read whole (a run was cut there). Look whether a file in a shared folder is that space's; then take the line out by hand`);
  if (names) for (const file of plan.files) console.log(`moves to ${file.space}: ${file.from}`);
  if (names) for (const file of plan.left) if (!plan.unproved.includes(file) && !plan.named.includes(file)) console.log(`left: ${file}`);
  if (names) for (const file of plan.gone) console.log(`not on disk: ${file}`);
}
