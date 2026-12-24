/**
 * An identity a caller chose for a learning (`host.documents.learn`, #3142): the id, the file and the `created_by` core's
 * own write paths set (a session summary is `session-summary_<session>`, `ψ/memory/session-summaries/<session>.md`,
 * `session_summary`). oracle_learn over MCP never takes one: only the plugin SDK passes it, as the third argument of
 * `handleLearn`. Checked the way POST /api/learn checks `id` and `sourceFile` (src/routes/learn/safety.ts).
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '@/config.ts';
import { dirInside, nameTaken } from '@/util/dir-inside.ts';
import { INVALID_LEARNING_ID, INVALID_LEARNING_SOURCE_FILE, learningRealLocation, learningSourcePath, ownLearningPath, safeLearningId, safeLearningSourceFile } from '@/routes/learn/safety.ts';
import { sourceFileClaimedElsewhere } from './read-owner.ts';
import { noteFolder, signed } from '@/vault/space-files.ts';

export const PROJECT_FOLDER_LEAVES_VAULT = "The project's folder in the vault is a link that leaves the vault: no note is written there";

export interface LearnIdentity { id?: string; sourceFile?: string; createdBy?: string }
/** `id`, `sourceFileRel` and `filePath` come together (the caller chose an id or a file) or not at all (only a created_by). */
export type ResolvedLearnIdentity =
  | { id: string; sourceFileRel: string; filePath: string; createdBy?: string }
  | { id?: undefined; createdBy?: string };

/** #3383: has another space a row on the file an identity names? Judged where the file really is, as POST /api/learn does. */
export function identityFileClaimed(sqlite: Database, rel: string, tenantId: string): boolean {
  return sourceFileClaimedElsewhere(sqlite, rel, learningRealLocation(rel), [process.env.ORACLE_REPO_ROOT || REPO_ROOT], tenantId);
}

const CREATED_BY = /^[A-Za-z0-9._:-]{1,80}$/;

/** `null` when the caller chose nothing; throws when what it chose is unsafe or taken. An id alone gets `ψ/memory/learnings/<id>.md`; a file alone gets a fresh id. */
export function resolveLearnIdentity(identity: LearnIdentity | undefined, newId: () => string, rowExists: (id: string) => boolean, claimed: (rel: string) => boolean = () => false): ResolvedLearnIdentity | null {
  if (!identity || (identity.id === undefined && identity.sourceFile === undefined && identity.createdBy === undefined)) return null;
  const { id: wantedId, sourceFile, createdBy } = identity;
  if (wantedId !== undefined && (typeof wantedId !== 'string' || !safeLearningId(wantedId))) throw new Error(INVALID_LEARNING_ID);
  if (createdBy !== undefined && (typeof createdBy !== 'string' || !CREATED_BY.test(createdBy))) throw new Error('Invalid learning createdBy');
  if (wantedId === undefined && sourceFile === undefined) return { createdBy };
  const own = noteFolder(process.env.ORACLE_REPO_ROOT || REPO_ROOT, 'memory/learnings', { row: true });
  if (own.own) { // a private space: its own folder and a name without words, whatever file the caller named
    if (wantedId !== undefined && rowExists(wantedId)) throw new Error(`File already exists: ${wantedId}.md`);
    own.ensure();
    const name = own.name(new Date().toISOString().slice(0, 10), '');
    return { id: wantedId ?? `learning_${name}`, sourceFileRel: `${own.rel}/${name}.md`, filePath: path.join(own.dir, `${name}.md`), createdBy };
  }
  const id = wantedId ?? newId();
  const rel = sourceFile === undefined ? `ψ/memory/learnings/${id}.md` : typeof sourceFile === 'string' ? safeLearningSourceFile(sourceFile) : null;
  const filePath = !rel ? null : sourceFile === undefined ? ownLearningPath(rel) : learningSourcePath(rel); // only a file the caller names is judged
  if (!rel || !filePath) throw new Error(INVALID_LEARNING_SOURCE_FILE);
  // core's session summary says the same thing ("File already exists: <name>.md"); a caller maps it to its 409
  if (wantedId !== undefined && rowExists(id)) throw new Error(`File already exists: ${path.basename(rel)}`);
  // #3383: a file another space has a row on is taken, said the way an existing file is
  if (sourceFile !== undefined && claimed(rel)) throw new Error(`File already exists: ${path.basename(rel)}`);
  if (nameTaken(filePath)) throw new Error(`File already exists: ${path.basename(rel)}`);
  return { id, sourceFileRel: rel, filePath, createdBy };
}

export type LearnLocation = { id: string; filePath: string; sourceFileRel: string };

/**
 * Where a learning with no chosen identity goes: a private space's own folder, else the vault's project folder, else core's canonical ψ/memory/learnings,
 * under the first `<date>_<slug>[-N]` that is free as a file there and, with `idTaken`, as an id (one key for every folder).
 */
export function defaultLearnLocation(o: { vaultRoot: string | null; projectDir: string; dateStr: string; slug: string; idTaken?: (id: string) => boolean }): LearnLocation {
  const own = noteFolder(REPO_ROOT, 'memory/learnings', { row: true });
  if (own.own) { // a private space: never the shared folder, nor the vault's project folder
    own.ensure();
    for (;;) {
      const name = own.name(o.dateStr, o.slug);
      const filePath = path.join(own.dir, `${name}.md`);
      if (!nameTaken(filePath) && !o.idTaken?.(`learning_${name}`)) return { id: `learning_${name}`, filePath, sourceFileRel: `${own.rel}/${name}.md` };
    }
  }
  const dir = o.vaultRoot
    ? dirInside(o.vaultRoot, o.projectDir, 'ψ', 'memory', 'learnings') // the project's folder, only inside the vault (throws before the mkdir)
    // Write to canonical REPO_ROOT, not ctx.repoRoot (the MCP server's cwd): the dashboard's /api/file resolves source_file
    // against REPO_ROOT, so writing relative to cwd produces "local file not found" (#557).
    : path.join(REPO_ROOT, 'ψ/memory/learnings');
  fs.mkdirSync(dir, { recursive: true });
  // Suffix instead of throwing: two learnings a day sharing a slug is ordinary, and certain for non-ASCII patterns, which all
  // fall back to the same 'learning' slug. The caller is an AI that does not retry. Mirrors routes/learn/crud.ts. (#2819)
  const free = (tail: string) => !nameTaken(path.join(dir, `${o.dateStr}_${tail}.md`)) && !o.idTaken?.(`learning_${o.dateStr}_${tail}`);
  let tail = o.slug;
  for (let suffix = 2; !free(tail) && suffix <= 500; suffix += 1) tail = `${o.slug}-${suffix}`;
  if (!free(tail)) tail = `${o.slug}-${Date.now()}`;
  const filename = `${o.dateStr}_${tail}.md`;
  return {
    id: `learning_${o.dateStr}_${tail}`,
    filePath: path.join(dir, filename),
    sourceFileRel: o.vaultRoot ? `${o.projectDir}/ψ/memory/learnings/${filename}` : `ψ/memory/learnings/${filename}`,
  };
}

const WRITE_TRIES = 20;

/**
 * The note's one write, never over anything: the file is created by this call or the call fails. When the name was taken
 * since it was picked (a file, a link, another writer), `next` gives the next free place and the text is rendered again
 * for its id; with no `next` (the caller chose the name) it is `File already exists`.
 */
export function writeLearnNote(first: LearnLocation, render: (id: string) => string, next?: () => LearnLocation): LearnLocation & { text: string } {
  for (let where = first, tries = 1; ; tries += 1) {
    const text = signed(render(where.id));
    try {
      fs.writeFileSync(where.filePath, text, { encoding: 'utf-8', flag: 'wx' });
      return { ...where, text };
    } catch (error) {
      if ((error as { code?: string }).code !== 'EEXIST') throw error;
      if (!next || tries >= WRITE_TRIES) throw new Error(`File already exists: ${path.basename(where.filePath)}`);
      where = next();
    }
  }
}
