/**
 * Note files and spaces: the one place that decides where a tool writes a file (`noteFolder`), and what a list or a read
 * of files may show (`hiddenFiles`, `withoutPrivateFiles`).
 *
 * Writing. A shared folder (`ψ/memory/learnings`, `ψ/inbox/handoff`)
 * is read by every space, so what a private space writes goes to that space's own folder, `ψ/tenants/<space>/...`: the
 * place the REST inbox always used, which the readers (tenantPathOwner) and the index walks (vault-scope.ts) already
 * know as one space's own. A file no row will name (`row: false`: a handoff, a trace's learning) cannot be told from a
 * shared one later, so every named space writes those to its own folder.
 *
 * In a private space a file name carries no words of the note, only the date and an id: a name shows up in lists,
 * logs and git, which the text never does. Every text goes through `signed`: the file of a named space says whose it is, so an index
 * can be built from the files alone (src/indexer/whose-file.ts).
 *
 * Reading. A file has no space column, so its owner is asked: the `ψ/tenants/<space>/` it lies in, what its head says (`signed` puts it there),
 * the row that names it, and the trace that wrote it (src/indexer/other-space-notes.ts, the rule the index runs use). It holds for files
 * written before each space had its own folder.
 */
import type { Database } from 'bun:sqlite';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { filesOfOtherSpaces } from '../indexer/other-space-notes.ts';
import { isPrivateSpace } from '../middleware/private-spaces.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import { DEFAULT_TENANT_ID, activeTenantId, runWithTenant, tenantDataPath } from '../middleware/tenant.ts';
import { tenantPathOwner } from '../tools/read-owner.ts';
import { dirInside, realLocation, within } from '../util/dir-inside.ts';
import { closedFiles } from '@/indexer/closed-notes.ts';

const PSI = 'ψ';
export const PRIVATE_SOURCE_FILE = 'A private space keeps its notes in its own folder: leave sourceFile out';

export interface NoteFolder {
  /** Absolute. Not created yet: `ensure()` does. */
  dir: string;
  /** `dir` relative to the repo root, slashes one way: the start of a `source_file`. */
  rel: string;
  /** True in the space's own folder, false in the shared one. */
  own: boolean;
  /** The nth file name to try, without `.md`. */
  name(stamp: string, slug: string, n?: number): string;
  ensure(): void;
}

/** The folder of `kind` for the calling space. Throws when a link on the way leads out of ψ. */
export function noteFolder(repoRoot: string, kind: 'memory/learnings' | 'inbox/handoff', opts: { row: boolean }): NoteFolder {
  const space = activeTenantId();
  const secret = isPrivateSpace(space);
  const psi = path.join(repoRoot, PSI);
  const name = (stamp: string, slug: string, n = 1) =>
    secret ? `${stamp}_${randomBytes(4).toString('hex')}` : `${stamp}_${slug}${n > 1 ? `-${n}` : ''}`;
  if (!secret && (opts.row || space === DEFAULT_TENANT_ID)) {
    const dir = path.join(psi, kind);
    return { dir, rel: `${PSI}/${kind}`, own: false, name, ensure: () => { fs.mkdirSync(dir, { recursive: true }); } };
  }
  const [top, ...rest] = kind.split('/');
  const dir = dirInside(psi, path.relative(psi, tenantDataPath(path.join(psi, top))), ...rest);
  return {
    dir, rel: path.relative(repoRoot, dir).split(path.sep).join('/'), own: true, name,
    ensure: () => { fs.mkdirSync(dir, { recursive: true }); if (secret) keepOutOfGit(dir, rest.length + 1); },
  };
}

/** The ψ may be a git repo that is pushed: a private space's folder tells git to leave it out. */
export function keepOutOfGit(dir: string, up = 0): void {
  const file = path.join(dir, ...Array<string>(up).fill('..'), '.gitignore');
  try { fs.writeFileSync(file, '*\n', { flag: 'wx' }); } catch (error) {
    if ((error as { code?: string }).code !== 'EEXIST') throw error;
  }
}

/** Where a named space's own folders are, absolute: `ψ/tenants/<space>`, made or not. */
export function spaceRoot(repoRoot: string, space: string): string {
  return path.dirname(runWithTenant(space, () => tenantDataPath(path.join(repoRoot, PSI, 'memory'))));
}

/** Of these paths (as a `source_file` spells them), the ones a caller in `space` (undefined = every space) is not shown. `root`: what they are relative to; the notes root unless given. */
export function hiddenFiles(sqlite: Database, files: string[], space: string | undefined, root?: string): Set<string> {
  const me = canonicalSpaceId(space ?? DEFAULT_TENANT_ID);
  const hidden = filesOfOtherSpaces(sqlite, files.map((file) => ({ id: file, source_file: file })), me, { asks: 'reader', root });
  for (const file of files) {
    const owner = tenantPathOwner(file);
    if (owner && owner !== me) hidden.add(file);
  }
  for (const file of closedFiles(sqlite, files, me, root)) hidden.add(file);
  return hidden;
}

/** What a row or a trace may call the file at this place: from each ψ on the way, and in a vault from the project before the first one. Each name with the folder it counts from. */
function namesAt(place: string): Array<{ root: string; name: string }> {
  const parts = place.split(path.sep), psis = parts.flatMap((part, i) => (part === PSI ? [i] : []));
  return [...psis, ...psis.slice(0, 1).map((i) => i - 3)].filter((i) => i > 0).map((i) => ({ root: parts.slice(0, i).join(path.sep) || path.sep, name: parts.slice(i).join('/') }));
}

/**
 * The same for files found on the disk, as absolute paths: each is judged by the place it really has, whatever folder a caller had looked through.
 * `roots`: where this server keeps notes; the ψ of one may be a link to a folder of another name.
 */
export function hiddenPlaces(sqlite: Database, files: string[], space: string | undefined, roots: string[]): Set<string> {
  const byRoot = new Map<string, Map<string, string[]>>(), out = new Set<string>();
  const own = roots.flatMap((root) => { const psi = realLocation(path.join(root, PSI)); return psi ? [{ root, psi }] : []; });
  for (const file of files) {
    const real = realLocation(file) ?? file, inOwn = own.filter(({ psi }) => within(psi, real)).map(({ root, psi }) => ({ root, name: [PSI, ...path.relative(psi, real).split(path.sep)].join('/') }));
    for (const { root, name } of [...namesAt(file), ...namesAt(real), ...inOwn]) {
      const names = byRoot.get(root) ?? new Map<string, string[]>();
      names.set(name, [...names.get(name) ?? [], file]); byRoot.set(root, names);
    }
  }
  for (const [root, names] of byRoot) for (const name of hiddenFiles(sqlite, [...names.keys()], space, root)) for (const file of names.get(name)!) out.add(file);
  return out;
}

export { withoutPrivateFiles } from './private-copies.ts';
export { signed } from '../indexer/note-head.ts';
