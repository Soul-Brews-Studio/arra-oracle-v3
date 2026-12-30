/**
 * `host.documents.put` (SDK 0.2.9): a plugin stores documents of its own, with a type of its own (a library's `book`), so
 * core search, the vectors, Studio and MCP find them like any note. Before this a plugin could only write a learning
 * (`learn`, with ψ files) or index a ψ/learn file (`index`, stored as a learning), so a library of books would have
 * landed in the learnings.
 *
 * - The plugin owns its ids: stored as `plugin_<name>_<id>` with source_file `plugin/<name>/<id>`. A second put of the same
 *   id updates it; another plugin's id, or a vault note's, is never touched (the takeover guard refuses an id that already
 *   belongs to another file).
 * - Written under the active tenant, chunked and full-text indexed like the indexer's rows (storeDocuments), and queued for
 *   one vector job per document and model, the rule `documents.index` follows (a chunk with a pending job is not queued again).
 * - Up to MAX_PUT documents a call; a bad one fails the whole call before anything is written. An all-spaces request is refused.
 * - SDK 0.3.0: `supersedes` marks an older document of the plugin's own as superseded (documents-supersede.ts); `{ vectors: false }` queues no vector job.
 */
import type { OracleDocument } from '@/types.ts';
import { isPrivateSpace } from '@/middleware/private-spaces.ts';
import type { HostPutDoc, HostPutResult } from './types.ts';
import { alreadySuperseded, applySupersedes, checkSupersedeFields, preflightSupersedes } from './documents-supersede.ts';

export const MAX_PUT = 500;
export const MAX_PUT_CHARS = 200_000;
const TYPE_RE = /^[a-z][a-z0-9-]{0,31}$/;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:#-]{0,159}$/;

const safeName = (plugin: string) => plugin.replace(/[^A-Za-z0-9-]+/g, '-');
export const pluginDocId = (plugin: string, id: string) => `plugin_${safeName(plugin)}_${id}`;
export const pluginSourceFile = (plugin: string, id: string) => `plugin/${safeName(plugin)}/${id}`;

function check(docs: unknown): asserts docs is HostPutDoc[] {
  if (!Array.isArray(docs) || docs.length === 0) throw new Error('host.documents.put needs a non-empty array of documents');
  if (docs.length > MAX_PUT) throw new Error(`host.documents.put takes up to ${MAX_PUT} documents a call, got ${docs.length}`);
  const seen = new Set<string>();
  docs.forEach((d, i) => {
    const at = `host.documents.put: document ${i}`;
    if (typeof d !== 'object' || d === null) throw new Error(`${at} is not an object`);
    const doc = d as Record<string, unknown>;
    if (typeof doc.id !== 'string' || !ID_RE.test(doc.id)) throw new Error(`${at}: id must match ${ID_RE}, got ${JSON.stringify(doc.id)}`);
    if (seen.has(doc.id)) throw new Error(`${at}: id ${doc.id} is twice in this call`);
    seen.add(doc.id);
    if (typeof doc.type !== 'string' || !TYPE_RE.test(doc.type)) throw new Error(`${at}: type must match ${TYPE_RE}, got ${JSON.stringify(doc.type)}`);
    if (typeof doc.content !== 'string' || !doc.content.trim()) throw new Error(`${at}: content must be non-empty text`);
    if (doc.content.length > MAX_PUT_CHARS) throw new Error(`${at}: content is over ${MAX_PUT_CHARS} characters`);
    if (doc.title !== undefined && typeof doc.title !== 'string') throw new Error(`${at}: title must be text`);
    if (doc.project !== undefined && doc.project !== null && typeof doc.project !== 'string') throw new Error(`${at}: project must be text or null`);
    if (doc.concepts !== undefined && (!Array.isArray(doc.concepts) || doc.concepts.some((c) => typeof c !== 'string'))) throw new Error(`${at}: concepts must be a list of text`);
    if (doc.createdAt !== undefined && !Number.isFinite(doc.createdAt)) throw new Error(`${at}: createdAt must be a number (ms)`);
  });
  checkSupersedeFields(docs, (i) => `host.documents.put: document ${i}`);
}

/** The takeover guard kept a row of this document (the id itself or one of its chunks): it must not supersede anything. */
const wasRefused = (refused: Set<string>, plugin: string, id: string) => {
  const base = pluginDocId(plugin, id);
  return [...refused].some((r) => r === base || r.startsWith(`${base}__chunk_`));
};

export async function putPluginDocuments(plugin: string, docs: unknown, opts?: { vectors?: boolean }): Promise<HostPutResult> {
  if ((await import('@/middleware/tenant.ts')).allSpacesActive()) throw new Error('host.documents.put is refused under an all-spaces request: name one space');
  (await import('@/middleware/space-create-context.ts')).assertSpaceTakesWrite('host.documents.put'); // a new space is made by an admin (#3388)
  check(docs);
  const now = Date.now();
  const wanted = docs;
  const rows: OracleDocument[] = docs.map((d) => ({
    id: pluginDocId(plugin, d.id),
    type: d.type as OracleDocument['type'],
    source_file: pluginSourceFile(plugin, d.id),
    content: d.title?.trim() ? `# ${d.title.trim()}\n\n${d.content}` : d.content,
    concepts: d.concepts ?? [],
    created_at: d.createdAt ?? now,
    updated_at: now,
    project: d.project ?? null,
  }));
  const [{ sqlite, db }, { storeDocuments }, jobs, { tenantIdForWrite }, { hostIndexModels }] = await Promise.all([
    import('@/db/index.ts'), import('@/indexer/storage.ts'), import('@/indexer/jobs.ts'), import('@/middleware/tenant.ts'), import('./documents-index.ts'),
  ]);
  const tenant = tenantIdForWrite();
  const privateTenantWrite = (): boolean => isPrivateSpace(tenant); // keyword-only space: no vector job (#3383)
  preflightSupersedes(sqlite, plugin, wanted, tenant);
  const frozen = alreadySuperseded(sqlite, plugin, wanted, tenant);
  const kept = rows.filter((r) => !frozen.has(wanted[rows.indexOf(r)].id));
  const refused = await storeDocuments(sqlite, db, null, null, kept, { createdBy: `plugin:${plugin}`, tenantId: tenant });
  for (const id of frozen) refused.add(pluginDocId(plugin, id));
  const files = kept.map((r) => r.source_file);
  const ids: string[] = [];
  const byFile = sqlite.query<{ id: string }, [string, string]>('SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = ? ORDER BY id');
  for (const file of files) for (const row of byFile.all(file, tenant)) if (!refused.has(row.id)) ids.push(row.id);
  const errors: string[] = [];
  const superseded = applySupersedes(sqlite, plugin, wanted.filter((d) => !frozen.has(d.id) && !wasRefused(refused, plugin, d.id)), tenant, errors);
  if (opts?.vectors === false || privateTenantWrite()) return { ids, refused: [...refused], superseded, jobs: 0, errors };
  let models: Record<string, { collection: string }>;
  try { models = await hostIndexModels(); } catch (error) {
    return { ids, refused: [...refused], superseded, jobs: 0, errors: [...errors, `failed to resolve vector models: ${error instanceof Error ? error.message : String(error)}`] };
  }
  const active = sqlite.query<{ count: number }, [string]>(`SELECT COUNT(*) AS count FROM indexing_jobs WHERE doc_id = ? AND status IN ('pending', 'claimed')`);
  let queued = 0;
  for (const id of ids) {
    try {
      if ((active.get(id)?.count ?? 0) > 0) continue;
      queued += jobs.enqueueIndexJob(sqlite, { docId: id, models }).length;
    } catch (error) { errors.push(`failed to enqueue vector jobs for ${id}: ${error instanceof Error ? error.message : String(error)}`); }
  }
  return { ids, refused: [...refused], superseded, jobs: queued, errors };
}
