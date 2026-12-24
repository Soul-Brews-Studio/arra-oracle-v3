/**
 * `host.documents` (#3133): the tools behind oracle_search, oracle_read, oracle_list, oracle_learn and oracle_supersede
 * (src/tools/*), called with the context an HTTP route builds for them (src/routes/search/chain.ts): core's database,
 * the repo root, the vector store. So the tenant rules, the ψ-file side effects of a learn and the JSON are the MCP
 * tools' own, and a test holds them equal (tests/plugins/sdk/documents-equal-mcp.test.ts).
 *
 * Each call returns what the tool put in its text as JSON, and throws when the tool answered with `isError`.
 * A learn announces `core:document-learned` (also oracle_learn over MCP, POST /api/learn, a trace distill and a session
 * capture); a supersede announces `core:document-superseded` from runSupersede (events.ts).
 */
import { announceCoreEvent } from './events.ts';
import type { HostDocuments } from './types.ts';
import type { ToolContext, ToolResponse } from '@/tools/types.ts';
import { openRows } from '@/indexer/closed-notes.ts';

export type DocumentsNeeds = { search: boolean; get: boolean; list: boolean; learn: boolean; supersede: boolean; index: boolean; bumpUsage?: boolean; retrieve?: boolean; put?: boolean };

let contextOverride: (() => Promise<ToolContext>) | null = null;
/** Tests: hand the tools a context of their own (a store of their own). */
export function setHostDocumentsContext(make: (() => Promise<ToolContext>) | null): void { contextOverride = make; }

async function toolContext(): Promise<ToolContext> {
  if (contextOverride) return contextOverride();
  const [{ db, sqlite }, { REPO_ROOT }, vector, pkg] = await Promise.all([
    import('@/db/index.ts'),
    import('@/config.ts'),
    import('@/vector/factory.ts'),
    import('../../../package.json', { with: { type: 'json' } }),
  ]);
  return {
    db, sqlite, repoRoot: process.env.ORACLE_REPO_ROOT || REPO_ROOT, vectorStatus: 'connected', version: pkg.default.version,
    get vectorStore() { return vector.getVectorStoreByModel(); }, // only a search that goes to vectors asks for it
  };
}

/** A store under a space this server does not know, from a caller who is not an admin, throws (#3388, src/middleware/space-create-context.ts). */
const takesWrite = async (call: string) => (await import('@/middleware/space-create-context.ts')).assertSpaceTakesWrite(`host.documents.${call}`);

/** What a tool said, as the value a plugin wants. */
export function unwrapTool(response: ToolResponse): unknown {
  const text = response.content.map((part) => part.text).join('\n');
  if (response.isError) throw new Error(text || 'document call failed');
  try { return JSON.parse(text); } catch { return text; }
}

/** `core:document-learned` { id, file, pattern, source?, project? } after a learn that worked (oracle_learn's answer carries id and file). */
export function announceLearned(response: ToolResponse, input: { pattern?: string; source?: string; project?: string }): void {
  if (response.isError) return;
  try {
    const { id, file } = JSON.parse(response.content[0]?.text ?? '{}') as { id?: string; file?: string };
    announceCoreEvent('core:document-learned', { id, file, pattern: input.pattern, source: input.source, project: input.project });
  } catch { /* the answer was not JSON: nothing to announce */ }
}

export function createHostDocuments(allowed: DocumentsNeeds, plugin = 'plugin'): HostDocuments {
  const documents: HostDocuments = {};
  if (allowed.search) documents.search = async (query, opts) => unwrapTool(await (await import('@/tools/search.ts')).handleSearch(await toolContext(), { ...opts, query } as never));
  if (allowed.get) documents.get = async (id) => unwrapTool(await (await import('@/tools/read.ts')).handleRead(await toolContext(), { id }));
  if (allowed.list) documents.list = async (opts) => unwrapTool(await (await import('@/tools/list.ts')).handleList(await toolContext(), (opts ?? {}) as never));
  if (allowed.learn) {
    documents.learn = async (input) => {
      await takesWrite('learn');
      const { id, sourceFile, createdBy, ...learning } = input;
      const response = await (await import('@/tools/learn.ts')).handleLearn(await toolContext(), learning, { id, sourceFile, createdBy });
      const result = unwrapTool(response);
      announceLearned(response, input);
      return result;
    };
  }
  if (allowed.supersede) {
    documents.supersede = async (id, by, reason) => // runSupersede announces core:document-superseded
      unwrapTool(await (await import('@/tools/supersede.ts')).handleSupersede(await toolContext(), { oldId: id, newId: by, reason }));
  }
  if (allowed.bumpUsage) documents.bumpUsage = bumpUsage;
  if (allowed.index) documents.index = async (file, opts) => { await takesWrite('index'); return (await import('./documents-index.ts')).indexLearnFile(file, opts); };
  // SDK 0.2.9: a plugin's own documents with a type of its own (documents-put.ts), ids namespaced by the plugin's name
  if (allowed.put) documents.put = async (docs, opts) => (await import('./documents-put.ts')).putPluginDocuments(plugin, docs, opts);
  if (allowed.retrieve) {
    // Not a tool: the evidence step of POST /api/ask (src/search/ask-evidence.ts), which the ask plugin cannot rebuild from
    // oracle_search (the HTTP search route's tenant rules, as-of filter, entity re-rank and supersede flags).
    documents.retrieve = async (input) => (await import('@/search/ask-evidence.ts')).retrieveAskEvidence(input) as never;
  }
  return documents;
}

const CHUNK = 500;

/**
 * `host.documents.bumpUsage(ids)` (#3153): `bumpDocumentUsage` (src/server/logging.ts), the count a search that returned a
 * document adds. Only documents that exist and belong to the request's tenant (no tenant = the default tenant, #3316;
 * every tenant only inside an all-spaces read) are bumped; returns how many.
 */
async function bumpUsage(ids: string[]): Promise<number> {
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) throw new Error('host.documents.bumpUsage needs an array of document ids');
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return 0;
  const [{ sqlite }, { bumpDocumentUsage }, { readTenantId }] = await Promise.all([import('@/db/index.ts'), import('@/server/logging.ts'), import('@/middleware/tenant.ts')]);
  const tenant = readTenantId();
  let bumped = 0;
  for (let i = 0; i < unique.length; i += CHUNK) {
    const part = unique.slice(i, i + CHUNK);
    const rows = sqlite.query(`SELECT id FROM oracle_documents WHERE id IN (${part.map(() => '?').join(',')})${tenant ? ' AND tenant_id = ?' : ''}${openRows(sqlite, 'oracle_documents')}`)
      .all(...part, ...(tenant ? [tenant] : [])) as Array<{ id: string }>;
    for (const row of rows) { bumpDocumentUsage(row.id); bumped += 1; }
  }
  return bumped;
}
