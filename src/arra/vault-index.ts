/**
 * Index the markdown of a shared vault into the local DB as source `hub:<name>`.
 *
 * The vault is the truth; these rows are a cache. A file is one document: id `hub:<name>:<path>`,
 * origin `hub:<name>`, FTS content = the body. Changed files are rewritten, new ones inserted.
 * A file that left the vault is SUPERSEDED (`superseded_by = '_vault_removed'`), never deleted —
 * git still has it, and the row says where it went.
 *
 * A file of another space (its `ψ/tenants/<space>/`, or a private space's note) is not indexed: these rows are for everybody.
 * A row an earlier sync made of such a file is removed with its text, not superseded.
 *
 * Vectors: every new or changed row is queued on the indexer job queue (one job per configured
 * model), so `arra sync` embeds only the diff. With no embedder the rows are FTS-only.
 */

import type { Database } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import fs from 'fs';
import path from 'path';
import { parseFrontmatterList, parseFrontmatterString, stripFrontmatter } from '../indexer/frontmatter.ts';
import { enqueueIndexJob } from '../indexer/jobs.ts';
import { FTS_CONTENT_BY_ID, FTS_DELETE_BY_ID } from '../search/fts-lookup.ts';
import { ftsContent } from '../search/fts-write.ts';
import { removeDocuments } from '../indexer/remove-documents.ts';
import { noteVectorsToRemove } from '../indexer/vectors-to-remove.ts';
import { DEFAULT_TENANT_ID } from '../middleware/tenant.ts';
import { privateSpaces } from '../middleware/private-spaces.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import { headOf } from '../indexer/note-head.ts';
import { closedToRun, whoseFile } from '../indexer/whose-file.ts';
import { withoutPrivateFiles } from '../vault/private-copies.ts';
import { documentTierResolver, sqliteSettingReader } from '../tiers/for-docs.ts';
import { refreshAfterRun } from '@/indexer/closed-notes.ts';
import { closeWords } from '@/indexer/leave-out.ts';

export interface VaultFile { rel: string; content: string }
export interface IndexReport { files: number; added: number; updated: number; unchanged: number; removed: number; queued: number; /** Files of other spaces, not indexed. */ leftOut?: number }

const SKIP_DIRS = new Set(['.git', '.arra', 'node_modules']);

/** Every `.md` file under `root`, relative paths, sorted. */
export function readVaultFiles(root: string): VaultFile[] {
  const out: VaultFile[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) { if (!SKIP_DIRS.has(entry.name)) walk(path.join(dir, entry.name)); continue; }
      if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
      const abs = path.join(dir, entry.name);
      out.push({ rel: path.relative(root, abs).split(path.sep).join('/'), content: fs.readFileSync(abs, 'utf-8') });
    }
  };
  if (fs.existsSync(root)) walk(root);
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

export const docIdFor = (vault: string, rel: string) => `hub:${vault}:${rel}`;

function docType(content: string, rel: string): string {
  const declared = parseFrontmatterString(content, ['type']);
  if (declared) return declared;
  if (/retrospectives?\//.test(rel)) return 'retro';
  if (/resonance\//.test(rel)) return 'principle';
  return 'learning';
}

function ftsBody(content: string, rel: string): string {
  const title = parseFrontmatterString(content, ['title']);
  const body = stripFrontmatter(content).trim();
  return title && !body.includes(title) ? `${title}\n\n${body}` : body || rel;
}

/** Of these vault files, the ones `space` may have as its own rows. */
function filesFor(sqlite: Database, space: string, files: VaultFile[]): VaultFile[] {
  const open = files.filter((file) => !closedToRun(whoseFile(file.rel, headOf(file.content)), canonicalSpaceId(space)))
    .map((file) => ({ relativePath: file.rel, content: file.content, file }));
  return withoutPrivateFiles(sqlite, open, { space }).map(({ file }) => file);
}

/** Rows of an earlier sync whose file is another space's: one of `leftOut`, or one that has left the vault since. */
function removeRowsOfOthers(sqlite: Database, vault: string, space: string, leftOut: Set<string>): number {
  const prefix = `${docIdFor(vault, '')}`;
  const text = sqlite.query(FTS_CONTENT_BY_ID);
  const rows = (sqlite.query('SELECT id FROM oracle_documents WHERE origin = ? AND lower(tenant_id) = lower(?)').all(`hub:${vault}`, space) as Array<{ id: string }>)
    .filter(({ id }) => id.startsWith(prefix))
    .map(({ id }) => ({ rel: id.slice(prefix.length), content: privateSpaces().size ? (text.get(id) as { content: string } | null)?.content ?? '' : '' }));
  const mine = new Set(filesFor(sqlite, space, rows).map((row) => row.rel));
  const theirs = rows.filter((row) => leftOut.has(row.rel) || !mine.has(row.rel)).map((row) => prefix + row.rel);
  if (theirs.length) sqlite.transaction(() => { noteVectorsToRemove(sqlite, theirs); removeDocuments({ sqlite, db: drizzle(sqlite) as never }, theirs); }).immediate();
  return theirs.length;
}

export function indexVaultFiles(
  sqlite: Database,
  vault: string,
  all: VaultFile[],
  opts: { models?: Record<string, { collection: string }>; tenantId?: string } = {},
): IndexReport {
  const origin = `hub:${vault}`;
  const tenant = opts.tenantId ?? DEFAULT_TENANT_ID;
  const now = Date.now();
  const current = sqlite.query(FTS_CONTENT_BY_ID);
  const existing = sqlite.query('SELECT id, superseded_by FROM oracle_documents WHERE id = ?');
  const isSame = (id: string, body: string) => { const row = existing.get(id) as { superseded_by: string | null } | null; return !!row && !row.superseded_by && (current.get(id) as { content: string } | null)?.content === body; };
  let files = filesFor(sqlite, tenant, all);
  if (privateSpaces().size) { // what has words of a private note is closed before it is stored, and the note itself is not stored
    const coming = files.map((file) => ({ id: docIdFor(vault, file.rel), source_file: `${origin}/${file.rel}`, content: ftsBody(file.content, file.rel), type: 'learning' as const, concepts: [], created_at: now, updated_at: now }));
    const notes = closeWords(sqlite, coming.filter((doc) => !isSame(doc.id, doc.content)), canonicalSpaceId(tenant), (name) => name);
    files = files.filter((file) => !notes.has(`${origin}/${file.rel}`));
  }
  const kept = new Set(files);
  const leftOut = new Set(all.filter((file) => !kept.has(file)).map((file) => file.rel));
  const report: IndexReport = { files: files.length, added: 0, updated: 0, unchanged: 0, removed: removeRowsOfOthers(sqlite, vault, tenant, leftOut), queued: 0, ...(leftOut.size ? { leftOut: leftOut.size } : {}) };
  const insertDoc = sqlite.query(`INSERT INTO oracle_documents
    (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, origin, project, created_by, tier)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`);
  const updateDoc = sqlite.query(`UPDATE oracle_documents SET type = ?, concepts = ?, updated_at = ?, indexed_at = ?,
    superseded_by = NULL, superseded_at = NULL, superseded_reason = NULL, created_by = ?, tier = ? WHERE id = ?`);
  const tierOf = documentTierResolver(sqliteSettingReader(sqlite));
  const delFts = sqlite.query(FTS_DELETE_BY_ID);
  const insFts = sqlite.query('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)');
  const changed: string[] = [];
  const tierFor = (file: VaultFile) => tierOf({ tier_hint: parseFrontmatterString(file.content, ['tier']) ?? undefined, source_file: file.rel, type: docType(file.content, file.rel) });

  sqlite.transaction(() => {
    const seen = new Set<string>();
    for (const file of files) {
      const id = docIdFor(vault, file.rel);
      seen.add(id);
      const body = ftsBody(file.content, file.rel);
      const concepts = parseFrontmatterList(file.content, ['concepts', 'tags']);
      const by = parseFrontmatterString(file.content, ['shared_by', 'author']);
      if (isSame(id, body)) { report.unchanged += 1; continue; }
      if (existing.get(id)) {
        updateDoc.run(docType(file.content, file.rel), JSON.stringify(concepts), now, now, by, tierFor(file), id);
        report.updated += 1;
      } else {
        insertDoc.run(id, tenant, docType(file.content, file.rel), `${origin}/${file.rel}`, JSON.stringify(concepts), now, now, now, origin, by, tierFor(file));
        report.added += 1;
      }
      delFts.run(id);
      insFts.run(id, ftsContent(sqlite, id, body), concepts.join(' '));
      changed.push(id);
    }
    const gone = sqlite.query(`SELECT id FROM oracle_documents WHERE origin = ? AND superseded_by IS NULL`).all(origin) as Array<{ id: string }>;
    const supersede = sqlite.query(`UPDATE oracle_documents SET superseded_by = '_vault_removed', superseded_at = ?,
      superseded_reason = 'file no longer in the vault (git history keeps it)' WHERE id = ?`);
    for (const { id } of gone) if (!seen.has(id)) { supersede.run(now, id); report.removed += 1; }
  })();

  if (changed.length || report.removed) refreshAfterRun(sqlite, changed);

  if (opts.models && Object.keys(opts.models).length) {
    for (const id of changed) {
      try { report.queued += enqueueIndexJob(sqlite, { docId: id, models: opts.models }).length; } catch { /* no jobs table: FTS-only */ }
    }
  }
  return report;
}
