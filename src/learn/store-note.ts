/**
 * The one way a new learning enters the database once its file is written: the document row, its search text, its entity
 * links and pointers, its learn_log line and `core:document-learned`. All of it in one space, the caller's own
 * (tenantIdForWrite), named on every row: a row that leaves the space out takes the column's default, `default`.
 * Used by POST /api/learn (src/routes/learn/crud.ts) and handleLearn (src/server/handlers.ts: trace distill, capture).
 */
import { eq } from 'drizzle-orm';
import { db, learnLog, oracleDocuments, oracleFts, sqlite } from '@/db/index.ts';
import { indexableBody } from '@/indexer/frontmatter.ts';
import { tenantIdForWrite } from '@/middleware/tenant.ts';
import { announceCoreEvent } from '@/plugins/sdk/events.ts';
import { replaceEntityLinks } from '@/search/entity-ranking.ts';
import { ftsContent } from '@/search/fts-write.ts';
import { replaceDocumentPointers } from '@/search/pointer-index.ts';

export interface NewLearning {
  id: string;
  sourceFile: string;
  /** What the caller wrote down. */
  pattern: string;
  /** The whole file: the index gets its body, the frontmatter stays in the file (#3026). */
  markdown: string;
  concepts: string[];
  now: number;
  source?: string;
  origin?: string | null;
  project?: string | null;
  tier?: string;
}

export function upsertFts(id: string, content: string, concepts: string[]): void {
  db.delete(oracleFts).where(eq(oracleFts.id, id)).run(); // FTS5 has no unique constraint on id
  db.insert(oracleFts).values({ id, content: ftsContent(db, id, content), concepts: concepts.join(' ') }).run();
}

export function storeLearning(note: NewLearning): void {
  const { id, sourceFile, pattern, concepts, now } = note;
  const tenantId = tenantIdForWrite();
  const project = note.project || null;
  db.insert(oracleDocuments).values({
    id,
    tenantId,
    type: 'learning',
    sourceFile,
    concepts: JSON.stringify(concepts),
    createdAt: now,
    updatedAt: now,
    indexedAt: now,
    origin: note.origin || null,
    project,
    createdBy: 'oracle_learn',
    ...(note.tier ? { tier: note.tier } : {}),
  }).run();
  const content = indexableBody(note.markdown);
  upsertFts(id, content, concepts);
  replaceEntityLinks(sqlite, { documentId: id, tenantId, content, concepts, now });
  replaceDocumentPointers(sqlite, { documentId: id, tenantId, content, concepts, timestamp: now });
  db.insert(learnLog).values({
    documentId: id,
    tenantId,
    patternPreview: pattern.slice(0, 200),
    source: note.source ?? 'Oracle Learn',
    concepts: JSON.stringify(concepts),
    createdAt: now,
    project,
  }).run();
  announceCoreEvent('core:document-learned', { id, file: sourceFile, pattern, source: note.source, project: note.project ?? undefined }); // host.events (#3133)
}
