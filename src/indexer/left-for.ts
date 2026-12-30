/**
 * What an index run says at its end about files that are not in this space's index because of what they say themselves (whose-file.ts): how
 * many, for whom, what a person has to do, and the command of every space that still has files in no index. So nobody takes a rebuild for whole
 * while a space is missing.
 *
 * Names are for the owner of the server: the name of another space, a file's path, the list of private spaces. He starts a run on the machine
 * or with the master token. Anybody else, a space with its own token too, is told numbers.
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { isPrivateSpace, privateSpaces } from '../middleware/private-spaces.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import { DEFAULT_TENANT_ID, isValidTenantId } from '../middleware/tenant.ts';
import { writers, type Row } from '../cli/notes/evidence.ts';
import { ownerlessFiles } from '../cli/notes/ownerless.ts';
import { folded, sameFile } from '../cli/notes/spellings.ts';
import { tracesNaming } from '../cli/notes/traces.ts';
import { quoted, withEnv } from '../cli/shell-line.ts';
import { DEFAULT_ORACLE_DATA_DIR, ORACLE_DATA_DIR } from '../config.ts';
import { ORACLE_DB_FILE } from '../const.ts';
import type { OracleDocument } from '../types.ts';
import { vaultOf } from '../vault/vault-of.ts';
import { readHead } from './note-head.ts';
import type { Said } from './other-space-notes.ts';
import { privateSince, sinceLines } from './private-since.ts';
import { whoseFile, type Whose } from './whose-file.ts';

export interface RunEnd {
  root: string; space: string;
  /** Filled by the run's own question whose each file is (filesOfOtherSpaces). */
  said: Map<string, Said>;
  /** Notes of this run whose successor is in no index. */
  lost: number;
  /** What the run has in its index. */
  docs: Array<Pick<OracleDocument, 'source_file' | 'head'>>;
  /** Does the reader of these lines own the server? */
  owner: boolean;
}
type BySpace = Map<string, Set<string>>;
const SHOWN = 20;
const shown = (files: string[]) => `${files.slice(0, SHOWN).join(', ')}${files.length > SHOWN ? ` and ${files.length - SHOWN} more` : ''}`;
/**
 * The run of a space, for a shell that has nothing set: which spaces are private, where the database is and where the notes are. Without the list a private
 * space's run takes everybody's notes for its own. `list`: with those this server does not know as private yet.
 */
const commandOn = (sqlite: Database, root: string) => (space: string, list = [...privateSpaces()]): string => withEnv({
  ORACLE_PRIVATE_SPACES: list.length || process.env.ORACLE_PRIVATE_SPACES !== undefined ? list.join(',') : undefined,
  ORACLE_DATA_DIR: ORACLE_DATA_DIR === DEFAULT_ORACLE_DATA_DIR ? undefined : path.resolve(ORACLE_DATA_DIR),
  ORACLE_DB_PATH: sqlite.filename === path.join(ORACLE_DATA_DIR, ORACLE_DB_FILE) ? undefined : sqlite.filename,
  ORACLE_REPO_ROOT: path.resolve(root),
  ORACLE_TENANT_ID: space === DEFAULT_TENANT_ID ? undefined : space,
}, 'bun run index');
const counts = (map: BySpace) => [...map].sort(([a], [b]) => a.localeCompare(b)).map(([space, files]) => `${space}: ${files.size}`).join(', ');
const total = (map: BySpace) => [...map.values()].reduce((sum, files) => sum + files.size, 0);

/** The note files in the other spaces' own folders, which only their runs read. By name; nothing is opened, no link is followed. */
export function ownFolders(root: string, me: string): Map<string, string[]> {
  const out = new Map<string, string[]>(), base = path.join(root, 'ψ', 'tenants');
  let spaces: fs.Dirent[] = [];
  try { spaces = fs.readdirSync(base, { withFileTypes: true }); } catch { return out; } // no space has one
  for (const entry of spaces) {
    const space = canonicalSpaceId(entry.name);
    if (!entry.isDirectory() || !isValidTenantId(space) || space === me || space === DEFAULT_TENANT_ID) continue; // no run reads ψ/tenants/default/
    const files = ['memory', 'inbox'].flatMap((folder) => {
      try {
        return fs.readdirSync(path.join(base, entry.name, folder), { recursive: true, withFileTypes: true }).filter((file) => file.isFile() && file.name.endsWith('.md'))
          .map((file) => path.relative(root, path.join(file.parentPath, file.name)).split(path.sep).join('/'));
      } catch { return []; }
    });
    if (files.length) out.set(space, files);
  }
  return out;
}

/** Has another space a note in a folder of its own here? Then this is a folder of notes, also when a run for `me` finds none. */
export const othersHaveNotes = (root: string, me: string): boolean => ownFolders(root, canonicalSpaceId(me)).size > 0;

/** The commands that put files which say that they are this private space's where they belong: the same folder below the space's own. */
function moves(root: string, space: string, files: string[]): string[] {
  return files.slice(0, SHOWN).map((file) => {
    const below = file.slice(file.lastIndexOf('ψ/') + 2), folder = /^(?:memory|inbox)\/.*\//.test(below) ? path.posix.dirname(below) : 'memory/learnings';
    const to = path.join(root, 'ψ', 'tenants', space, folder);
    return `  mkdir -p ${quoted(to)} && mv -n ${quoted(path.join(root, file))} ${quoted(`${to}/`)}`;
  });
}

export function endOfRun(sqlite: Database, { root, space: me, said, lost, docs, owner }: RunEnd): string[] {
  const left: BySpace = new Map(), rest: BySpace = new Map(), unknown: BySpace = new Map(), kept: string[] = [], outside: string[] = [], home: string[] = [], unsure: string[] = [], lines: string[] = [];
  let asked: ReturnType<typeof storedFor> | null = null;
  const stored = (file: string) => (asked ??= storedFor(sqlite, root, me))(file), command = commandOn(sqlite, root);
  const put = (map: BySpace, space: string, file: string) => { map.set(space, (map.get(space) ?? new Set()).add(file)); };
  const sort = (file: string, whose: Whose) => {
    if (whose.unplaced === 'not known as private') put(unknown, whose.space!, file);
    else if (whose.unplaced === 'two names' || whose.unplaced === 'whose is not said') unsure.push(`${file} (${whose.names.join(' or ') || 'it names no space'})`);
    else if (whose.space === me) (stored(file) ? home : outside).push(file);
    else if (whose.space !== null || !stored(file)) put(whose.space === null ? rest : left, whose.space ?? DEFAULT_TENANT_ID, file); // else its own, in another spelling of the name
  };
  for (const [file, { whose, kept: stays }] of said) if (stays && whose.space !== me) kept.push(file); else sort(file, whose);
  if (owner) for (const [space, files] of ownFolders(root, me)) for (const file of files) {
    if (isPrivateSpace(space)) put(left, space, file); else sort(file, whoseFile(file, readHead(path.join(root, file)))); // of a private one the name is enough
  }

  if (left.size) lines.push(`${owner ? `Left for ${counts(left)}` : `${total(left)} file(s) left out`}: another space's, by their folder or their head`);
  if (kept.length) lines.push(`${kept.length} file(s) say in their head that they are another space's, and a note of this space is stored on them: they stay. ${shown(kept)}`);
  const known = [...new Set([...privateSpaces(), ...[...unknown.keys()].sort()])];
  if (unknown.size) lines.push(`${total(unknown)} file(s) say that they are private${owner ? ` (${counts(unknown)})` : ''}, and this server does not know their space as private: in no index, and nobody reads them.${
    owner ? ` Start with ORACLE_PRIVATE_SPACES=${known.join(',')} and a token for each (docs/private-spaces.md), then: ${[...unknown.keys()].sort().map((space) => command(space, known)).join('; ')}` : ''}`);
  if (unsure.length) lines.push(`${unsure.length} file(s) say that they are private, and not clearly whose: in no index, and nobody reads them, until ${owner ? `a person has looked. ${shown(unsure)}` : 'the owner of the server has looked'}`);
  if (outside.length) {
    lines.push(`${outside.length} file(s) say that they are a note of ${me} and do not lie in its folder: in no index until they are moved there${owner ? ':' : ''}`);
    if (owner) lines.push(...moves(root, me, outside), ...(outside.length > SHOWN ? [`  and ${outside.length - SHOWN} more: run again after these`] : []));
  }
  if (home.length) lines.push(`${home.length} file(s) say that they are a note of ${me}, do not lie in its folder, and a note it stored is on them: ${owner
    ? 'the move takes each home with that note. Stop the server, then bun run src/cli/index.ts notes move-private-files --names (docs/private-spaces.md, steps 3 and 4)' : 'they stay there until the owner of the server has moved them'}`);
  if (lost) lines.push(`${lost} note(s) replaced by one that is not here: they keep the mark`);
  const isNew = inNoIndex(sqlite, root), nobodys = [...rest.get(DEFAULT_TENANT_ID) ?? []].filter((file) => isNew(file, DEFAULT_TENANT_ID)).length;
  if (nobodys) lines.push(`${nobodys} new file(s) of the shared folder say nothing of themselves: left to the default space. A note for ${me} goes into its own folder, or through a tool`);
  if (!owner) return lines;
  lines.push(...fromBefore(sqlite, root));
  if (!isPrivateSpace(me)) for (const file of beforeDefault(sqlite, me, docs)) put(rest, DEFAULT_TENANT_ID, file);
  return [...lines, ...stillToRun(isNew, new Map([...left, ...rest]), command)];
}

/** Has a tool of this space stored a note, or a trace of it a finding, under this name? An `mv` would leave that note without a file, and the next run would make a second one. */
function storedFor(sqlite: Database, root: string, me: string): (file: string) => boolean {
  const rows = sqlite.query("SELECT id, source_file, tenant_id, created_by, created_at, indexed_at FROM oracle_documents WHERE lower(tenant_id) = ? AND instr(source_file, 'ψ/') > 0").all(me) as Row[];
  const own = [...writers(rows).map((row) => row.source_file), ...[...tracesNaming(sqlite)].filter(([, by]) => by.every((trace) => trace.space === me)).map(([file]) => file)];
  const names = new Map<string, string[]>();
  for (const name of own) names.set(folded(name), [...names.get(folded(name)) ?? [], name]);
  return (file) => (names.get(folded(file)) ?? []).some((name) => name === file || sameFile(path.join(root, name), path.join(root, file)));
}

/** What names no space and is from before the private spaces had folders of their own (ownerless.ts), and since when that is. */
function fromBefore(sqlite: Database, root: string): string[] {
  if (privateSpaces().size === 0) return [];
  const since = privateSince(sqlite, root), n = ownerlessFiles(sqlite, { root, vaultRoot: vaultOf(sqlite), traces: tracesNaming(sqlite) }, since).length;
  const closed = `${n} hand-off(s) or finding(s) of a trace name no space and may be from before ${since ? new Date(since.at).toISOString() : 'the private spaces had folders of their own'}: closed to everybody until a person has looked. bun run src/cli/index.ts notes move-private-files --names lists them`;
  return [...(n ? [closed] : []), ...sinceLines(sqlite, root)];
}

/** A named space's run on an index the default space has nothing in: the files of it that nobody says whose they are. */
function beforeDefault(sqlite: Database, me: string, docs: RunEnd['docs']): string[] {
  if (sqlite.query("SELECT 1 FROM oracle_documents WHERE lower(COALESCE(tenant_id, 'default')) = 'default' LIMIT 1").get()) return [];
  return [...new Set(docs.filter((doc) => whoseFile(doc.source_file, doc.head ?? null).space === null).map((doc) => doc.source_file))];
}

/** Has no run of this space read the file yet? One without a word in it never is. */
function inNoIndex(sqlite: Database, root: string): (file: string, space: string) => boolean {
  const has = sqlite.query("SELECT 1 FROM oracle_documents WHERE source_file = ? AND lower(COALESCE(tenant_id, 'default')) = ? LIMIT 1");
  const blank = (file: string) => { try { const at = path.join(root, file); return fs.statSync(at).size < 64 && !fs.readFileSync(at, 'utf-8').trim(); } catch { return true; } };
  return (file, space) => !has.get(file, space) && !blank(file);
}

/** Every space with files that no run has read yet, and its command. */
function stillToRun(isNew: (file: string, space: string) => boolean, left: BySpace, command: (space: string) => string): string[] {
  const waiting = [...left].map(([space, files]) => ({ space, n: [...files].filter((file) => isNew(file, space)).length })).filter(({ n }) => n > 0).sort((a, b) => a.space.localeCompare(b.space));
  return waiting.length ? [`In no index yet: ${waiting.map(({ space, n }) => `${space} ${n}`).join(', ')}. Still to run: ${waiting.map(({ space }) => command(space)).join('; ')}`] : [];
}
