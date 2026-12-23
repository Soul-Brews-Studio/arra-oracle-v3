import { t } from 'elysia';
import { and, eq } from 'drizzle-orm';
import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { db, learnLog, oracleDocuments, sqlite } from '@/db/index.ts';
import { activeTenantId, tenantIdForWrite } from '@/middleware/tenant.ts';
import { announceCoreEvent } from '@/plugins/sdk/events.ts';
import { replaceEntityLinks } from '@/search/entity-ranking.ts';
import { replaceDocumentPointers } from '@/search/pointer-index.ts';
import { conceptsFrom, learningContent, slugFor } from './content.ts';
import { indexableBody } from '@/indexer/frontmatter.ts';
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
import { ftsContent as ftsSearchText } from '@/search/fts-write.ts';
import { FTS_CONTENT_BY_ID } from '@/search/fts-lookup.ts';
import { tenantDocumentError } from '@/routes/supersede/model.ts';
import { SOURCE_FILE_OTHER_SPACE, sourceFileTaken } from './claim.ts';
import { createTierRefusal, moveLearningTo, tierMoveRefusal, updateTierRefusal } from './tier.ts';
import { storedProject } from '@/tools/project-name.ts';
import { sharingDenied } from '@/server/note-sharing.ts';
import { createShares, updateShares } from './shares.ts';
export type LearnDoc = typeof oracleDocuments.$inferSelect;
const oracleFts = sqliteTable('oracle_fts', {
  id: text('id'),
  content: text('content'),
  concepts: text('concepts'),
});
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
function upsertFts(id: string, content: string, concepts: string[]): void {
  db.delete(oracleFts).where(eq(oracleFts.id, id)).run();
  db.insert(oracleFts).values({ id, content: ftsSearchText(db, id, content), concepts: concepts.join(' ') }).run();
}
const MAX_ID_TRIES = 1000;
function nextIdentity(pattern: string, requestedId?: string, requestedSourceFile?: string) {
  if (requestedId) {
    return {
      id: requestedId,
      sourceFile: requestedSourceFile ?? `ψ/memory/learnings/${requestedId}.md`,
    };
  }
  const date = new Date().toISOString().slice(0, 10);
  const slug = slugFor(pattern);
  // The id is ONE primary key across tenants, so the probe is global (as src/tools/learn.ts is): a tenant-scoped probe
  // stopped on another tenant's id and the request then failed 409 'Learning id unavailable' (#3328). A caller's own
  // sourceFile never changes between tries, so only the id bumps; an existing file is createLearning's 409.
  for (let suffix = 1; suffix <= MAX_ID_TRIES; suffix += 1) {
    const tail = suffix === 1 ? slug : `${slug}-${suffix}`;
    const id = `learning_${date}_${tail}`;
    const sourceFile = requestedSourceFile ?? `ψ/memory/learnings/${date}_${tail}.md`;
    if (db.select({ id: oracleDocuments.id }).from(oracleDocuments).where(eq(oracleDocuments.id, id)).get()) continue;
    if (requestedSourceFile || !nameTaken(ownLearningPath(sourceFile))) return { id, sourceFile }; // the default folder as the operator made it
  }
  return null;
}
// No tenant header = the default tenant (#3313): GET/PATCH/DELETE /api/learn/:id never reach another tenant's learning.
export function rowById(id: string): LearnDoc | undefined {
  const base = and(eq(oracleDocuments.id, id), eq(oracleDocuments.type, 'learning'));
  return db.select().from(oracleDocuments).where(and(base, eq(oracleDocuments.tenantId, activeTenantId()))).get();
}
export function responseRow(row: LearnDoc) {
  return { ...row, concepts: conceptsFrom(row.concepts) };
}
/** `request`: who asks, for a note that paired oracles would read. */
export function createLearning(body: LearnCreateBody, agent = false, request?: Request) {
  const pattern = body.pattern?.trim();
  if (!pattern) return { status: 400, body: { error: 'Missing required field: pattern' } };
  const refused = createTierRefusal(body.tier, agent);
  if (refused) return refused;
  if (body.id !== undefined && !safeLearningId(body.id)) return { status: 400, body: { error: INVALID_LEARNING_ID } };
  const project = storedProject(body.project); // a project that is not a project name is refused before anything is written
  if (!project.ok) return { status: 400, body: { error: project.error } };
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
  if (db.select({ id: oracleDocuments.id }).from(oracleDocuments).where(eq(oracleDocuments.id, identity.id)).get()) {
    return { status: 409, body: { error: 'Learning id unavailable' } };
  }
  const content = learningContent(pattern, concepts, body.source, body.tier || undefined);
  const denied = sharingDenied(createShares(identity.sourceFile, content), request);
  if (denied) return { status: denied.status, body: { error: denied.error } };
  const written = writeLearningFile(identity.sourceFile, content, !requestedSourceFile);
  if (written === 'invalid') return { status: 400, body: { error: INVALID_LEARNING_SOURCE_FILE } };
  if (written === 'exists') return { status: 409, body: { error: 'Learning sourceFile already exists' } };
  const tenantId = tenantIdForWrite();
  db.insert(oracleDocuments).values({
    id: identity.id,
    tenantId,
    type: 'learning',
    sourceFile: identity.sourceFile,
    concepts: JSON.stringify(concepts),
    createdAt: now,
    updatedAt: now,
    indexedAt: now,
    origin: body.origin ?? null,
    project: project.project ?? null,
    createdBy: 'oracle_learn',
    ...(body.tier ? { tier: body.tier } : {}),
  }).run();
  // the file keeps its frontmatter; the index gets the body only, as the indexer does (#3026): the REST path
  // indexed the whole file, so search and the Overview wisdom card showed `--- title: ... ---` (2026-12-20)
  const body_ = indexableBody(content);
  upsertFts(identity.id, body_, concepts);
  replaceEntityLinks(sqlite, { documentId: identity.id, tenantId, content: body_, concepts, now });
  replaceDocumentPointers(sqlite, { documentId: identity.id, tenantId, content: body_, concepts, timestamp: now });
  db.insert(learnLog).values({
    documentId: identity.id,
    tenantId,
    patternPreview: pattern.slice(0, 200),
    source: body.source ?? 'Oracle Learn',
    concepts: JSON.stringify(concepts),
    createdAt: now,
    project: project.project ?? null,
  }).run();
  announceCoreEvent('core:document-learned', { id: identity.id, file: identity.sourceFile, pattern, source: body.source, project: body.project }); // host.events (#3133)
  return { status: 200, body: { success: true, file: identity.sourceFile, id: identity.id } };
}
export function updateLearning(id: string, body: LearnUpdateBody, request?: Request) {
  const existing = rowById(id);
  if (!existing) return { status: 404, body: { error: 'Learning not found' } };
  const refused = updateTierRefusal(body.tier);
  if (refused) return refused;
  if (body.supersededBy) {
    const error = tenantDocumentError({ oldId: id, newId: body.supersededBy });
    if (error) return { status: 400, body: { error } }; // a successor in another tenant is not found here (#3383)
  }
  const sameProject = body.project === existing.project; // the row's own value sent back changes nothing, whatever it is
  const project = sameProject ? null : storedProject(body.project);
  if (project && !project.ok) return { status: 400, body: { error: project.error } };
  const now = Date.now();
  const set: Partial<LearnDoc> = { updatedAt: now, indexedAt: now };
  if (body.sourceFile !== undefined && body.sourceFile !== existing.sourceFile) { // the row's own value sent back changes nothing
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
  const content = body.pattern?.trim()
    ? learningContent(body.pattern.trim(), nextConcepts)
    : ftsContent(id) ?? learningContent(existing.sourceFile, nextConcepts);
  upsertFts(id, content, nextConcepts);
  const row = db.update(oracleDocuments)
    .set(set)
    .where(and(eq(oracleDocuments.id, id), eq(oracleDocuments.type, 'learning'),
      eq(oracleDocuments.tenantId, activeTenantId())))
    .returning()
    .get();
  replaceEntityLinks(sqlite, { documentId: id, tenantId: row.tenantId, content, concepts: nextConcepts, now });
  replaceDocumentPointers(sqlite, { documentId: id, tenantId: row.tenantId, content, concepts: nextConcepts, timestamp: now });
  if (body.tier) {
    const moved = moveLearningTo(row.sourceFile, body.tier);
    if (!moved.ok) return { status: moved.status, body: { error: moved.error } };
    return { status: 200, body: responseRow(rowById(id) ?? row) };
  }
  return { status: 200, body: responseRow(row) };
}
export function softDeleteLearning(id: string) {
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
    removeNoteRows(sqlite, [id]);
    return marked;
  }).immediate();
  return { status: 200, body: { id: row.id, deleted: 'soft', supersededAt: row.supersededAt } };
}
