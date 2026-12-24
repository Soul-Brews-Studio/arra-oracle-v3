import { t } from 'elysia';
import { and, eq } from 'drizzle-orm';
import { REPO_ROOT } from '@/config.ts';
import { db, oracleDocuments, sqlite } from '@/db/index.ts';
import { activeTenantId } from '@/middleware/tenant.ts';
import { replaceEntityLinks } from '@/search/entity-ranking.ts';
import { replaceDocumentPointers } from '@/search/pointer-index.ts';
import { storeLearning, upsertFts } from '@/learn/store-note.ts';
import { conceptsFrom, learningContent, slugFor } from './content.ts';
import { changedByCaller, keepFirstWords } from '@/indexer/note-words.ts';
import { removeNoteRows } from '@/indexer/remove-documents.ts';
import {
  INVALID_LEARNING_ID,
  INVALID_LEARNING_SOURCE_FILE,
  learningSourcePath,
  ownLearningPath,
  safeLearningId,
  safeLearningSourceFile,
  writeLearningFile,
} from './safety.ts';
import { nameTaken } from '@/util/dir-inside.ts';
import { FTS_CONTENT_BY_ID } from '@/search/fts-lookup.ts';
import { tenantDocumentError } from '@/routes/supersede/model.ts';
import { PROJECT_OTHER_SPACE, projectTaken, SOURCE_FILE_OTHER_SPACE, sourceFileTaken } from './claim.ts';
import { PRIVATE_SOURCE_FILE, noteFolder } from '@/vault/space-files.ts';
import { createTierRefusal, moveLearningTo, tierMoveRefusal, updateTierRefusal } from './tier.ts';
import { storedProject } from '@/tools/project-name.ts';
import { openRow } from '@/indexer/closed-notes.ts';
import { idOfOthersFile } from '@/indexer/index-copy.ts';
import { markFile, reasonTooLong } from '@/learn/mark-file.ts';
import { sharingDenied } from '@/server/note-sharing.ts';
import { createShares, updateShares } from './shares.ts';
import { indexableBody } from '@/indexer/frontmatter.ts';
import type { ToldNote } from '@/learn/note-vector.ts';
export type LearnDoc = typeof oracleDocuments.$inferSelect;
export type LearnCreateBody = {
  pattern?: string;
  concepts?: string[] | string;
  source?: string;
  origin?: string | null;
  project?: string | null;
  id?: string;
  sourceFile?: string;
  tier?: string;
};
export type LearnUpdateBody = Partial<Pick<LearnCreateBody, 'pattern' | 'concepts' | 'origin' | 'project' | 'sourceFile' | 'tier'>> & {
  supersededBy?: string | null;
  supersededReason?: string | null;
};
const ConceptInput = t.Optional(t.Union([t.Array(t.String()), t.String()]));
export const CreateBody = t.Object({
  pattern: t.Optional(t.String()),
  concepts: ConceptInput,
  source: t.Optional(t.String()),
  origin: t.Optional(t.Nullable(t.String())),
  project: t.Optional(t.Nullable(t.String())),
  id: t.Optional(t.String()),
  sourceFile: t.Optional(t.String()),
  tier: t.Optional(t.String()),
});
export const UpdateBody = t.Object({
  pattern: t.Optional(t.String()),
  concepts: ConceptInput,
  origin: t.Optional(t.Nullable(t.String())),
  project: t.Optional(t.Nullable(t.String())),
  sourceFile: t.Optional(t.String()),
  supersededBy: t.Optional(t.Nullable(t.String())),
  supersededReason: t.Optional(t.Nullable(t.String())),
  tier: t.Optional(t.String()),
});
function ftsContent(id: string): string | null {
  return (sqlite.prepare(FTS_CONTENT_BY_ID).get(id) as { content: string } | null)?.content ?? null;
}
const MAX_ID_TRIES = 1000;
const REPO = () => process.env.ORACLE_REPO_ROOT || REPO_ROOT;
const learningsFolder = () => noteFolder(REPO(), 'memory/learnings', { row: true });
/** A private space's files have a name of their own making, in its own folder: a caller's choice of either is not one. */
const ownFolderOnly = () => learningsFolder().own;
function nextIdentity(pattern: string, requestedId?: string, requestedSourceFile?: string) {
  const date = new Date().toISOString().slice(0, 10);
  const folder = learningsFolder();
  if (folder.own) folder.ensure();
  if (requestedId) {
    const name = folder.own ? folder.name(date, '') : requestedId;
    return { id: requestedId, sourceFile: requestedSourceFile ?? `${folder.rel}/${name}.md` };
  }
  const slug = slugFor(pattern);
  // The id is ONE primary key across tenants, so the probe is global (as src/tools/learn.ts is): a tenant-scoped probe
  // stopped on another tenant's id and the request then failed 409 'Learning id unavailable' (#3328). A caller's own
  // sourceFile never changes between tries, so only the id bumps; an existing file is createLearning's 409.
  for (let suffix = 1; suffix <= MAX_ID_TRIES; suffix += 1) {
    const name = folder.name(date, slug, suffix);
    const id = `learning_${name}`;
    const sourceFile = requestedSourceFile ?? `${folder.rel}/${name}.md`;
    if (db.select({ id: oracleDocuments.id }).from(oracleDocuments).where(eq(oracleDocuments.id, id)).get()) continue;
    if (requestedSourceFile || !nameTaken(ownLearningPath(sourceFile))) return { id, sourceFile }; // the default folder as the operator made it
  }
  return null;
}
// No tenant header = the default tenant (#3313): GET/PATCH/DELETE /api/learn/:id never reach another tenant's learning.
export function rowById(id: string): LearnDoc | undefined {
  const base = and(eq(oracleDocuments.id, id), eq(oracleDocuments.type, 'learning'));
  return db.select().from(oracleDocuments).where(and(base, eq(oracleDocuments.tenantId, activeTenantId()), openRow(db))).get();
}
export function responseRow(row: LearnDoc) {
  return { ...row, concepts: conceptsFrom(row.concepts) };
}
/** `request`: who asks, for a note that paired oracles would read. `told` is the stored note, for its vector (src/learn/note-vector.ts). */
export function createLearning(body: LearnCreateBody, agent = false, request?: Request) {
  const pattern = body.pattern?.trim();
  if (!pattern) return { status: 400, body: { error: 'Missing required field: pattern' } };
  const refused = createTierRefusal(body.tier, agent);
  if (refused) return refused;
  if (body.id !== undefined && !safeLearningId(body.id)) return { status: 400, body: { error: INVALID_LEARNING_ID } };
  const project = storedProject(body.project); // a project that is not a project name is refused before anything is written
  if (!project.ok) return { status: 400, body: { error: project.error } };
  if (body.sourceFile !== undefined && ownFolderOnly()) return { status: 400, body: { error: PRIVATE_SOURCE_FILE } };
  const requestedSourceFile = body.sourceFile === undefined ? undefined : safeLearningSourceFile(body.sourceFile);
  if (requestedSourceFile === null) return { status: 400, body: { error: INVALID_LEARNING_SOURCE_FILE } };
  if (requestedSourceFile && sourceFileTaken(requestedSourceFile)) return { status: 400, body: { error: SOURCE_FILE_OTHER_SPACE } };
  if (requestedSourceFile && !learningSourcePath(requestedSourceFile)) return { status: 400, body: { error: INVALID_LEARNING_SOURCE_FILE } }; // a note under ψ/memory
  const now = Date.now();
  const concepts = conceptsFrom(body.concepts);
  const identity = nextIdentity(pattern, body.id, requestedSourceFile);
  if (!identity) return { status: 409, body: { error: 'Learning id unavailable' } };
  if (rowById(identity.id)) return { status: 409, body: { error: 'Learning already exists' } };
  // The id is one primary key across tenants: held by another tenant it is a generic 409, never a failed insert.
  if (db.select({ id: oracleDocuments.id }).from(oracleDocuments).where(eq(oracleDocuments.id, identity.id)).get()
    || (body.id && idOfOthersFile(sqlite, body.id, activeTenantId()))) {
    return { status: 409, body: { error: 'Learning id unavailable' } };
  }
  const content = learningContent(pattern, concepts, body.source, body.tier || undefined, identity.id);
  const denied = sharingDenied(createShares(identity.sourceFile, content), request);
  if (denied) return { status: denied.status, body: { error: denied.error } };
  const written = writeLearningFile(identity.sourceFile, content, !requestedSourceFile);
  if (written === 'invalid') return { status: 400, body: { error: INVALID_LEARNING_SOURCE_FILE } };
  if (written === 'exists') return { status: 409, body: { error: 'Learning sourceFile already exists' } };
  storeLearning({
    id: identity.id, sourceFile: identity.sourceFile, pattern, markdown: content, concepts, now,
    source: body.source, origin: body.origin, project: project.project, tier: body.tier,
  });
  const told: ToldNote = { id: identity.id, text: indexableBody(content), type: 'learning', sourceFile: identity.sourceFile, project: project.project, concepts };
  return { status: 200, body: { success: true, file: identity.sourceFile, id: identity.id }, told };
}
export function updateLearning(id: string, body: LearnUpdateBody, request?: Request) {
  const existing = rowById(id);
  if (!existing) return { status: 404, body: { error: 'Learning not found' } };
  const refused = updateTierRefusal(body.tier);
  if (refused) return refused;
  const tooLong = reasonTooLong(body.supersededReason);
  if (tooLong) return { status: 400, body: { error: tooLong } };
  if (body.supersededBy) {
    const error = tenantDocumentError({ oldId: id, newId: body.supersededBy });
    if (error) return { status: 400, body: { error } }; // a successor in another tenant is not found here (#3383)
  }
  const sameProject = body.project === existing.project; // the row's own value sent back changes nothing, whatever it is
  const project = sameProject ? null : storedProject(body.project);
  if (project && !project.ok) return { status: 400, body: { error: project.error } };
  if (project?.ok && projectTaken(project.project)) return { status: 400, body: { error: PROJECT_OTHER_SPACE } };
  const now = Date.now();
  const set: Partial<LearnDoc> = { updatedAt: now, indexedAt: now };
  if (body.sourceFile !== undefined && body.sourceFile !== existing.sourceFile) { // the row's own value sent back changes nothing
    if (ownFolderOnly()) return { status: 400, body: { error: PRIVATE_SOURCE_FILE } };
    const sourceFile = safeLearningSourceFile(body.sourceFile);
    if (!sourceFile) return { status: 400, body: { error: INVALID_LEARNING_SOURCE_FILE } };
    if (sourceFileTaken(sourceFile)) return { status: 400, body: { error: SOURCE_FILE_OTHER_SPACE } };
    if (!learningSourcePath(sourceFile)) return { status: 400, body: { error: INVALID_LEARNING_SOURCE_FILE } };
    set.sourceFile = sourceFile;
  }
  if (body.tier && !set.sourceFile) { // a new sourceFile was judged above
    const notMine = tierMoveRefusal(existing.sourceFile);
    if (notMine) return { status: notMine.status, body: { error: notMine.error } };
  }
  const denied = sharingDenied(updateShares(existing, set.sourceFile, body.tier), request); // the last question before anything is written
  if (denied) return { status: denied.status, body: { error: denied.error } };
  if (body.concepts !== undefined) set.concepts = JSON.stringify(conceptsFrom(body.concepts));
  if (body.origin !== undefined) set.origin = body.origin;
  if (project?.ok && body.project !== undefined) set.project = project.project ?? null;
  if (body.supersededBy !== undefined) set.supersededBy = body.supersededBy;
  if (body.supersededReason !== undefined) set.supersededReason = body.supersededReason;
  const nextConcepts = body.concepts === undefined ? conceptsFrom(existing.concepts) : conceptsFrom(body.concepts);
  const before = ftsContent(id), content = body.pattern?.trim()
    ? learningContent(body.pattern.trim(), nextConcepts)
    : before ?? learningContent(existing.sourceFile, nextConcepts);
  if (content !== before) keepFirstWords(sqlite, id); // also when a delete left it no words: these are the caller's
  const row = changedByCaller(sqlite, id, () => {
    upsertFts(id, content, nextConcepts);
    return db.update(oracleDocuments)
      .set(set)
      .where(and(eq(oracleDocuments.id, id), eq(oracleDocuments.type, 'learning'),
        eq(oracleDocuments.tenantId, activeTenantId())))
      .returning()
      .get();
  });
  replaceEntityLinks(sqlite, { documentId: id, tenantId: row.tenantId, content, concepts: nextConcepts, now });
  replaceDocumentPointers(sqlite, { documentId: id, tenantId: row.tenantId, content, concepts: nextConcepts, timestamp: now });
  const mark = body.supersededBy !== undefined || body.supersededReason !== undefined ? markFile(sqlite, id, request) : {}; // set or taken away: the file says it too
  if (body.tier) {
    const moved = moveLearningTo(row.sourceFile, body.tier);
    if (!moved.ok) return { status: moved.status, body: { error: moved.error } };
    return { status: 200, body: { ...responseRow(rowById(id) ?? row), ...mark } };
  }
  return { status: 200, body: { ...responseRow(row), ...mark } };
}
export function softDeleteLearning(id: string, request?: Request) {
  const existing = rowById(id);
  if (!existing) return { status: 404, body: { error: 'Learning not found' } };
  const now = Date.now();
  // One transaction: the row stays (marked), and nothing made from its text does, the search index and the fingerprint included.
  const row = sqlite.transaction(() => {
    const marked = db.update(oracleDocuments)
      .set({
        updatedAt: now,
        indexedAt: now,
        supersededAt: now,
        supersededReason: existing.supersededReason ?? 'soft-deleted via DELETE /api/learn/:id',
      })
      .where(and(eq(oracleDocuments.id, id), eq(oracleDocuments.type, 'learning'),
        eq(oracleDocuments.tenantId, activeTenantId())))
      .returning()
      .get();
    keepFirstWords(sqlite, id); // their hash, no text: a copy of the note is still known by it, and a page that only has its name is told from one
    changedByCaller(sqlite, id, () => removeNoteRows(sqlite, [id]));
    return marked;
  }).immediate();
  return { status: 200, body: { id: row.id, deleted: 'soft', supersededAt: row.supersededAt, ...markFile(sqlite, id, request) } };
}
