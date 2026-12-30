/**
 * What may leave a ψ for a place every caller, a pushed git repo or a bundle can show: every file but a private space's.
 *
 * A file is asked under every name it may have been stored by (`ψ/…` in its own repo, `<project>/ψ/…` in a vault repo), because
 * a row, a trace and the move's journal each know one of them only. It is private when
 *   - it lies in a private space's `ψ/tenants/<space>/`, or in a project named like a private space;
 *   - its head says so (src/indexer/whose-file.ts), also on a server that knows no private space yet;
 *   - a row, a trace or the text of a private note says so (src/indexer/other-space-notes.ts);
 *   - `notes move-private-files` moved it before and an old copy is back: the journal knows its old name and its bytes. A note
 *     with other words that the default space wrote itself under that name later stays its own.
 * A shared list that names private notes (`tier-overrides.json`, or any other file that is not a note) counts too: names are words.
 */
import type { Database } from 'bun:sqlite';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../config.ts';
import { closedToCaller, filesOfOtherSpaces, traceFilesIn, traceFilesOf } from '../indexer/other-space-notes.ts';
import { headOf, readHead } from '../indexer/note-head.ts';
import { isIndexCopy, partOfPrivateNote, writesNoFile, type IdRow } from '../indexer/index-copy.ts';
import { journalEntries, MOVE_JOURNAL } from '../indexer/moved-files.ts';
import { indexableBody } from '../indexer/frontmatter.ts';
import { textHash } from '../indexer/note-text.ts';
import { isPrivateSpace, privateSpaceOfProject, privateSpaces } from '../middleware/private-spaces.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import { hostProjectsOfPath } from '../middleware/tenant-project.ts';
import { DEFAULT_TENANT_ID } from '../middleware/tenant.ts';
import { privateOwnersOf, tenantPathOwner } from '../middleware/private-ground.ts';
import { trueToFile } from '../indexer/true-to-file.ts';
import { spaceRoot } from './space-files.ts';
import { closedFiles } from '@/indexer/closed-notes.ts';

export interface Candidate { relativePath: string; /** Read when `content` is not given; neither: judged by name. */ fullPath?: string; content?: string }
export interface AskOptions {
  /** The space that asks; its own files are never private to it. */
  space?: string;
  /** The project whose ψ this is: a note a tool wrote into the vault is stored as `<project>/ψ/…`. */
  project?: string | null;
  /** Repo roots whose move journals are read, next to the server's own. */
  roots?: string[];
  /** When this very text of a file was there first (ms): a clone gives every file a new date. Asked only when the words alone speak against it. */
  firstSeen?: (file: Candidate) => number | null;
}
/** `note`: a private space's own file. `list`: a shared file that names private notes. */
export type PrivateKind = 'note' | 'list';

const DATED_NAME = /\d{4}-\d{2}-\d{2}_[^\s"'`<>()[\]{},;\\/]+/gu;
const PSI_PATH = /ψ\/[^"'`<>\r\n]+?\.md/gu;
const stem = (file: string) => path.posix.basename(file).replace(/\.md$/i, '');
const sha256 = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const serverRoot = () => process.env.ORACLE_REPO_ROOT || REPO_ROOT;

/** `ψ/…` of a path that has a ψ in it. */
export function fromPsi(file: string): string | null {
  const at = file.split('/').indexOf('ψ');
  return at < 0 ? null : file.split('/').slice(at).join('/');
}

function spellings(file: string, project?: string | null): string[] {
  const psi = fromPsi(file);
  return [...new Set([file, ...(psi ? [psi, ...(project ? [`${project}/${psi}`] : [])] : [])])];
}

/** The old names and the bytes of every file the move command took out of a shared folder for a space other than `me`. */
function movedFiles(roots: string[], me: string): { names: Set<string>; bytes: Set<string> } {
  const names = new Set<string>(), bytes = new Set<string>();
  for (const root of new Set(roots.map((dir) => path.resolve(dir)))) for (const space of privateSpaces()) {
    if (space === me) continue;
    let text: string;
    try { text = fs.readFileSync(path.join(spaceRoot(root, space), MOVE_JOURNAL), 'utf-8'); } catch { continue; } // nothing was moved
    for (const entry of journalEntries(text).entries) { // also the one behind a line that was cut
      if (typeof entry.from === 'string') names.add(entry.from);
      if (typeof entry.sha256 === 'string') bytes.add(entry.sha256);
    }
  }
  return { names, bytes };
}

/** The names of private notes: dated names as they are, and `ψ/` paths. */
function privateNames(sqlite: Database, me: string, moved: Set<string>): Set<string> {
  const names = new Set<string>();
  const add = (file: string) => { const psi = fromPsi(file); if (psi) names.add(psi); names.add(stem(file)); };
  for (const file of moved) add(file);
  const spaces = [...privateSpaces()].filter((space) => space !== me);
  const list = spaces.map(() => '?').join(',');
  if (!spaces.length) return names;
  for (const row of sqlite.query(`SELECT id, source_file, tenant_id, created_by FROM oracle_documents WHERE lower(tenant_id) IN (${list})`).all(...spaces) as Array<{ id: string; source_file: string; tenant_id: string; created_by: string | null }>) {
    if (isIndexCopy(row)) continue; // that run reads the shared notes too
    add(row.source_file);
    names.add(row.id.replace(/^learning_/, ''));
  }
  for (const row of sqlite.query(`SELECT found_learnings AS f FROM trace_log WHERE lower(tenant_id) IN (${list}) AND found_learnings IS NOT NULL`).all(...spaces) as Array<{ f: string }>) {
    for (const file of traceFilesIn(row.f)) add(file);
  }
  return names;
}

/** The text without the `project:` line a sync adds (ensureFrontmatterProject), so a copy in the vault is known by its words. */
function withoutProjectLine(text: string): string {
  return text.replace(/^---\r?\nproject: [^\r\n]*\r?\n---\r?\n(?:\r?\n)?/, '').replace(/^(---\r?\n[\s\S]*?)\r?\nproject: [^\r\n]*(\r?\n---)/, '$1$2');
}

/** Every hash the text of a note can be stored under. */
export const textHashes = (text: string): string[] => [...new Set([text, indexableBody(text), withoutProjectLine(text)].filter((words) => words.trim()).map(textHash))];

/** The file says itself that it is a private space's other than `me`, or nobody can tell whose. */
function saysPrivate(sqlite: Database, file: Candidate, names: string[], me: string): boolean {
  if (!/\.md$/i.test(file.relativePath)) return false;
  const head = file.content !== undefined ? headOf(file.content) : file.fullPath !== undefined ? readHead(file.fullPath) : null;
  return [me, undefined].every((who) => closedToCaller(sqlite, names, file.fullPath ?? null, who, head)); // another open space's note is no secret
}

/** Of these files, the ones that must stay where they are, and why. */
export function privateFilesOf<T extends Candidate>(sqlite: Database, files: T[], opts: AskOptions = {}): Map<T, PrivateKind> {
  const out = new Map<T, PrivateKind>();
  const me = canonicalSpaceId(opts.space ?? DEFAULT_TENANT_ID);
  for (const file of files) if (saysPrivate(sqlite, file, spellings(file.relativePath, opts.project), me)) out.set(file, 'note');
  if (privateSpaces().size === 0 || files.length === 0) return out;
  const theirs = (space: string | null | undefined) => !!space && canonicalSpaceId(space) !== me && isPrivateSpace(space);
  const moved = movedFiles([serverRoot(), ...(opts.roots ?? [])], me);
  const listed = closedFiles(sqlite, files.flatMap((file) => spellings(file.relativePath, opts.project)), me);
  let names: Set<string> | null = null;
  const rule = { onlyPrivate: true, asks: 'rows' as const }; // what the file says was asked above

  const asked = files.map((file) => {
    const at = spellings(file.relativePath, opts.project);
    const isNote = /\.md$/i.test(file.relativePath);
    const bytes = file.content !== undefined ? Buffer.from(file.content) : readable(file.fullPath);
    const text = bytes && !bytes.subarray(0, 8192).includes(0) ? bytes.toString('utf-8') : null;
    const hashes = isNote && text ? textHashes(text) : [];
    return { file, at, isNote, text, hashes, back: moved.bytes.size > 0 && [bytes, isNote && text ? withoutProjectLine(text) : null].some((b) => b !== null && moved.bytes.has(sha256(b))) };
  });
  const named = filesOfOtherSpaces(sqlite, asked.flatMap(({ at }) => at.map((p) => ({ id: p, source_file: p }))), me, rule);
  // By its words a file is private only when no name it has makes it a note this space wrote: each name is asked alone. One that lies in no ψ is asked as if it did.
  const inPsi = (name: string) => (fromPsi(name) ? name : `ψ/${name}`);
  const byWords = [0, 1, 2].map((i) => filesOfOtherSpaces(sqlite,
    asked.flatMap(({ at, hashes }) => (at[i] ? hashes.map((note_hash) => ({ id: at[i]!, source_file: inPsi(at[i]!), note_hash })) : [])), me, rule));
  const inNamed = (file: T) => privateOwnersOf(file.relativePath).some(theirs);
  const own = writtenBy(sqlite, me, asked.flatMap(({ file, at }) => (moved.names.size || inNamed(file) ? at : [])), new Map(asked.flatMap(({ file, at }) => at.map((p) => [p, file.fullPath] as const))));
  // The words are those of a private note, and nothing else is: not when the file was there first.
  const byWordsOnly = (file: T, at: string[], hashes: string[]) => {
    if (hashes.length === 0 || !at.every((p, i) => byWords[i]!.has(inPsi(p)))) return false;
    const since = Math.min(changed(file.fullPath), opts.firstSeen?.(file) ?? Infinity);
    return filesOfOtherSpaces(sqlite, hashes.map((note_hash) => ({ id: at[0]!, source_file: inPsi(at[0]!), note_hash, since })), me, rule).size > 0;
  };

  /** The bytes of a moved note, but a trace or a tool of this space wrote this file. */
  const wrote = (file: T, at: string[]) => at.some((p) => own.has(p)) || traceFilesOf(sqlite, me, at, () => file.fullPath ?? '').size > 0;

  for (const { file, at, isNote, text, hashes, back } of asked) {
    const isPrivate = at.some((p) => named.has(p) || listed.has(p) || theirs(tenantPathOwner(p)))
      || (inNamed(file) && !at.some((p) => own.has(p))) // a project named like the space, unless this space's own tool wrote the note
      || byWordsOnly(file, at, hashes)
      || (back && !wrote(file, at)) || (at.some((p) => moved.names.has(p)) && !at.some((p) => own.has(p)));
    if (isPrivate || out.has(file)) { out.set(file, 'note'); continue; }
    if (isNote) continue;
    if (/^tier-overrides\.json/i.test(path.posix.basename(file.relativePath))) out.set(file, 'list');
    else if (text && namesOne(text, names ??= privateNames(sqlite, me, moved.names))) out.set(file, 'list');
  }
  return out;
}

export function withoutPrivateFiles<T extends Candidate>(sqlite: Database, files: T[], opts: AskOptions = {}): T[] {
  const theirs = privateFilesOf(sqlite, files, opts);
  return files.filter((file) => !theirs.has(file));
}

function namesOne(text: string, names: Set<string>): boolean {
  if (names.size === 0) return false;
  for (const [found] of text.matchAll(PSI_PATH)) if (names.has(found)) return true;
  for (const [found] of text.matchAll(DATED_NAME)) if (names.has(found) || names.has(found.replace(/\.md\b.*$/i, ''))) return true;
  return false;
}

const changed = (file: string | undefined) => { try { return file ? fs.statSync(file).mtimeMs : Infinity; } catch { return Infinity; } };

function readable(file: string | undefined): Buffer | null {
  if (file === undefined) return null;
  try { return fs.readFileSync(file); } catch { return null; }
}

/** Of these paths, the ones a tool wrote a note to for this space. `on`: where each lies, and a row that was only pointed at one does not count; without it every row does (the vault keeps the file then). */
export function writtenBy(sqlite: Database, space: string, files: string[], on?: Map<string, string | undefined>): Set<string> {
  const out = new Set<string>(), partOf = partOfPrivateNote(sqlite), isTrue = trueToFile(sqlite, (file) => { const at = on?.get(file); return at ? [at] : []; });
  for (let i = 0; i < files.length; i += 500) {
    const batch = files.slice(i, i + 500);
    for (const row of sqlite.query(`SELECT id, source_file, created_by, tenant_id FROM oracle_documents WHERE source_file IN (${batch.map(() => '?').join(',')})`).all(...batch) as IdRow[]) {
      if (!writesNoFile(row) && !isIndexCopy(row) && !partOf(row) && canonicalSpaceId(row.tenant_id ?? DEFAULT_TENANT_ID) === canonicalSpaceId(space) && isTrue(row)) out.add(row.source_file);
    }
  }
  return out;
}
