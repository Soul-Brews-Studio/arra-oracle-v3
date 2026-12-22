/**
 * Made-up notes asked on every surface that appends the words of a one-run Thai question (#3436): GET /api/search with no
 * space (http), in a named (space) and a private one (private), over all spaces (all), the oracle_search tool (mcp) and
 * hub search (hub). The meaning leg is a fake store. `control.words = false` gives the answer without the appended part.
 */
import { mock, spyOn } from 'bun:test';
import * as realFactory from '@/vector/factory.ts';
import { setupMultiFixture } from '../http/search/_multi-fixture.ts';

export const control = { words: true, hits: [] as Array<[id: string, similarity: number]>, fail: false, asked: 0 };
const { dir } = setupMultiFixture();
process.env.ORACLE_PRIVATE_SPACES = 'vaultx';
/** Id prefix per space; the surfaces of one space strip it. */
const PREFIX: Record<string, string> = { default: '', home: 'home:', vaultx: 'vaultx:' };
const store = {
  query: async (_question: string, k: number) => {
    control.asked++;
    if (control.fail) throw new Error('store is down');
    const hits = control.hits.flatMap(([id, similarity]) => Object.values(PREFIX).map((p) => ({ id: p + id, distance: (1 - similarity) * 2 }))).slice(0, k);
    return {
      ids: hits.map((hit) => hit.id), distances: hits.map((hit) => hit.distance), documents: hits.map((hit) => `text of ${hit.id}`),
      metadatas: hits.map((hit) => ({ type: 'learning', source_file: `${hit.id}.md` })),
    };
  },
  getStats: async () => ({ count: 100 }),
};
mock.module('@/vector/factory.ts', () => ({ ...realFactory, ensureVectorStoreConnected: async () => store }));
const real = { ...(await import('@/search/thai-words.ts')) };
mock.module('@/search/thai-words.ts', () => ({
  ...real, thaiWordsMatch: (...args: Parameters<typeof real.thaiWordsMatch>) => (control.words ? real.thaiWordsMatch(...args) : null),
}));

export const { db, sqlite } = await import('@/db/index.ts');
const { ftsContent } = await import('@/search/fts-write.ts');
const { replaceEntityLinks } = await import('@/search/entity-ranking.ts');
const { createTenantFetch, runWithTenant } = await import('@/middleware/tenant.ts');
const { default: routes } = await import('@/routes/search/routes.gen.ts');
const { handleSearch } = await import('@/tools/search.ts');
const { groupedSearch } = await import('@/arra/search.ts');
for (const id of ['home', 'vaultx']) sqlite.prepare("INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, 'active', 1, 1)").run(id, id);
for (const name of ['error', 'warn', 'log'] as const) spyOn(console, name).mockImplementation(() => {}); // every search prints a block

export interface Note {
  text: string; type?: string; tier?: string; project?: string; concepts?: string[]; origin?: string; file?: string;
  created?: number; validTime?: number; supersededBy?: string; supersededAt?: number; entities?: string[];
  saidBy?: string; postedBy?: string; saidAt?: number | string; room?: string;
}
export function put(name: string, note: Note | string, space = 'default'): void {
  const n: Note = typeof note === 'string' ? { text: note } : note;
  const id = PREFIX[space] + name;
  sqlite.prepare(`INSERT INTO oracle_documents (id, tenant_id, type, tier, source_file, concepts, project, origin, created_at, updated_at, indexed_at, valid_time, superseded_by, superseded_at, said_by, posted_by, said_at, room)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?, ?, ?, ?)`).run(id, space, n.type ?? 'learning', n.tier ?? 'learning', `${PREFIX[space]}${n.file ?? name}.md`,
    JSON.stringify(n.concepts ?? []), n.project ?? null, n.origin ?? null, n.created ?? 1, n.validTime ?? 1, n.supersededBy ? PREFIX[space] + n.supersededBy : null, n.supersededAt ?? null,
    n.saidBy ?? null, n.postedBy ?? null, n.saidAt ?? null, n.room ?? null);
  sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, ftsContent(sqlite, id, n.text), '');
  if (n.entities) replaceEntityLinks(sqlite, { documentId: id, tenantId: space, content: '', extraEntities: n.entities });
}
/** The same notes in the default, the named and the private space. */
export function putAll(notes: Record<string, Note | string>): void {
  for (const [name, note] of Object.entries(notes)) for (const space of Object.keys(PREFIX)) put(name, note, space);
}
export const others = (count: number): Record<string, string> => Object.fromEntries(Array.from({ length: count }, (_, i) => [`other${i}`, `บันทึกเรื่องสวนครัวลำดับ ${i}`]));

export type Hit = { id: string; score: number };
export type Answer = { hits: Hit[]; ids: string[]; total: number };
export type Params = Record<string, string | number>;
type Ask = (question: string, params?: Params) => Promise<Answer>;
const answer = (results: Hit[], total: number, prefix = ''): Answer => {
  const hits = results.map(({ id, score }) => ({ id: prefix && id.startsWith(prefix) ? id.slice(prefix.length) : id, score }));
  return { hits, ids: hits.map((hit) => hit.id), total };
};
const request = (question: string, params: Params = {}, headers: Record<string, string> = {}) => new Request(`http://local/api/search?${
  new URLSearchParams(Object.entries({ q: question, ...params }).map(([key, value]) => [key, String(value)]))}`, { headers });
const everySpace = createTenantFetch((req) => routes.handle(req), () => null);
/** The whole JSON answer; `space` '*' is all spaces. */
export const rawHttp = async (question: string, params?: Params, space?: string): Promise<any> => (space === '*'
  ? await everySpace(request(question, params, { 'X-Oracle-Tenant': '*' })) : await runWithTenant(space, () => routes.handle(request(question, params)))).json();
const http = (space?: string): Ask => async (question, params) => {
  const body = await rawHttp(question, params, space);
  if (body.error) throw new Error(body.error);
  return answer(body.results, body.total, space && PREFIX[space]);
};
export const rawMcp = async (question: string, params: Params = {}) => JSON.parse((await handleSearch(
  { db, sqlite, repoRoot: dir, vectorStore: store, vectorStatus: 'connected', version: 'test', entityLinkSearch: () => [] } as never,
  { query: question, limit: 10, ...params } as never)).content[0].text);
export const mcp: Ask = async (question, params) => { const body = await rawMcp(question, params); return answer(body.results, body.metadata.total); };

/** The paged surfaces. */
export const SURFACES: Record<'http' | 'space' | 'private' | 'all' | 'mcp', Ask> = {
  http: http(), space: http('home'), private: http('vaultx'), all: http('*'), mcp,
};
/** Hub search has one list per source: `self`, `hub:<name>`. */
export async function hub(question: string, limit = 10): Promise<Record<string, Hit[]>> {
  const { groups } = await groupedSearch(sqlite, question, limit);
  return Object.fromEntries(groups.map((group) => [group.source, group.results.map(({ id, score }) => ({ id, score }))]));
}
export async function withoutWords<T>(run: () => Promise<T>): Promise<T> {
  control.words = false;
  try { return await run(); } finally { control.words = true; }
}
