// The tools that write a note file, and every way a caller reads files or notes back, as one table each. On the
// space-notes box: 'relic' is private, 'cedar' is named, no space is `default`. All text is made up.
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, repoRoot, routesOf, toolContext, toolJson } from '@tests/_support/note-writers-kit.ts';
import { headersOf, runWithTenant } from '@tests/_support/space-notes-kit.ts';

const { Elysia } = await import('elysia');
const { createTenantFetch } = await import('@/middleware/tenant.ts');
const { createParamDecodeMiddleware } = await import('@/middleware/param-decode.ts'); // as on the server: a row a run made has an id with a `/` in it
const knowledge = (await import('@/routes/knowledge/index.ts')).knowledgeRoutes;
const traces = (await import('@/routes/traces/routes.gen.ts')).default;
const files = (await import('@/routes/files/routes.gen.ts')).default;
const research = (await import('@/routes/research/routes.gen.ts')).default;
const scan = (await import('@/routes/indexer/scan.ts')).default;
const supersede = (await import('@/routes/supersede/routes.gen.ts')).default;
const app = new Elysia().use(createParamDecodeMiddleware() as never).use(knowledge as never).use(traces as never).use(files as never).use(research as never).use(supersede as never).use((scan as never as { app?: never }).app ?? (scan as never));
export const call = routesOf(app as never);
const callAll = createTenantFetch((request) => (app as never as { handle(r: Request): Promise<Response> }).handle(request), () => null);

const { handleLearn: learnTool } = await import('@/tools/learn.ts');
const { handleOracleResearchNote } = await import('@/tools/oracle.ts');
const { handleTierTool } = await import('@/tools/tier-tool.ts');
const { handleHandoff } = await import('@/tools/handoff.ts');
const { handleInbox } = await import('@/tools/inbox.ts');
const { handleRead } = await import('@/tools/read.ts');
const { handleLearn: storeNote } = await import('@/server/handlers.ts');
const { createTrace } = await import('@/trace/store.ts');
const { verifyKnowledgeBase } = await import('@/verify/handler.ts');

type Json = Record<string, any>;
const tool = async (run: () => Promise<unknown>) => toolJson(await run() as never).out as Json;
/** A tool answers with a path from the root or with a whole one: the first of the two. */
export const relOf = (file: string): string => path.relative(repoRoot, path.resolve(repoRoot, file));
/** What each tool writes; `words` go into the text, and so into a slug where a shared name has one. Answers `{ file, id? }`. */
export const WRITERS: Record<string, (space: string, words: string) => Promise<{ file: string; id?: string }>> = {
  'oracle_learn': (space, words) => runWithTenant(space, () => tool(() => learnTool(toolContext(), { pattern: words } as never))) as never,
  'the plugin learn with an id and a file of its own': (space, words) => runWithTenant(space, () => tool(() => learnTool(toolContext(), { pattern: words } as never,
    { id: `plugin-note-${space}-${words.length}`, sourceFile: `ψ/memory/session-summaries/${words.split('\n')[0]!.replaceAll(' ', '-')}.md` }))) as never,
  'POST /api/learn': async (space, words) => (await call('POST', '/api/learn', { pattern: words }, headersOf(space))).body,
  'oracle_research_note': (space, words) => runWithTenant(space, () => tool(() => handleOracleResearchNote(toolContext(), { title: words.split('\n')[0], recommendation: words }))) as never,
  'POST /api/research/note': async (space, words) => (await call('POST', '/api/research/note', { title: `rest ${words.split('\n')[0]}`, recommendation: words }, headersOf(space))).body,
  'the remember tool of a tier': async (space, words) => {
    const { id } = await runWithTenant(space, () => tool(() => handleTierTool(toolContext(), 'remember', { text: words, said_by: 'ann' })));
    return { id, file: (dbMod.sqlite.prepare('SELECT source_file AS f FROM oracle_documents WHERE id = ?').get(id) as { f: string }).f };
  },
  'distill and capture': async (space, words) => runWithTenant(space, () => storeNote(words)),
  'a trace learning': async (space, words) => runWithTenant(space, () => {
    const { traceId } = createTrace({ query: `trace of ${words}`, foundLearnings: [words] } as never);
    const row = dbMod.sqlite.prepare('SELECT found_learnings AS f FROM trace_log WHERE trace_id = ?').get(traceId) as { f: string };
    return { file: JSON.parse(row.f)[0] as string };
  }),
  'oracle_handoff': (space, words) => runWithTenant(space, () => tool(() => handleHandoff(toolContext(), { content: words } as never))) as never,
  'POST /api/handoff': async (space, words) => (await call('POST', '/api/handoff', { content: words, slug: words }, headersOf(space))).body,
};

/** Runs an MCP tool or a function as a caller sees it: a space, `*` for Everything, undefined for no space at all. */
export async function as<T>(who: string | undefined, run: () => T | Promise<T>): Promise<T> {
  if (who !== '*') return await runWithTenant(who, run as () => Promise<T>);
  let out!: T;
  await createTenantFetch(async () => { out = await run(); return new Response('ok'); }, () => null)(new Request('http://local/', { headers: { 'x-oracle-tenant': '*' } }));
  return out;
}
const get = async (who: string | undefined, route: string, method = 'GET') => {
  if (who !== '*') return JSON.stringify((await call(method, route, method === 'POST' ? {} : undefined, who ? headersOf(who) : {})).body);
  return await (await callAll(new Request(`http://local${encodeURI(route)}`, { method, headers: { 'x-oracle-tenant': '*' } }))).text();
};

/** Every reader's answer as text, for one written file. */
export const READERS: Record<string, (who: string | undefined, file: string) => Promise<string>> = {
  'oracle_inbox': (who) => as(who, async () => JSON.stringify(toolJson(await handleInbox(toolContext(), { limit: 100 } as never)).out)),
  'GET /api/inbox': (who) => get(who, '/api/inbox?limit=100'),
  'oracle_read by path': (who, file) => as(who, async () => String(toolJson(await handleRead(toolContext(), { file } as never)).out.content ?? '')),
  'GET /api/file': (who, file) => get(who, `/api/file?path=${file}`),
  'POST /api/indexer/scan': (who) => get(who, '/api/indexer/scan', 'POST'),
  'oracle_verify': (who) => as(who, () => JSON.stringify(verifyKnowledgeBase({ repoRoot }))),
};

/** Every file under the shared ψ outside ψ/tenants, by path. */
export function sharedFiles(dir = path.join(repoRoot, 'ψ')): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'tenants' && path.basename(dir) === 'ψ' ? [] : sharedFiles(full);
    return [path.relative(repoRoot, full)];
  });
}
/** Rows outside `space` whose search text has the word. */
export const leaked = (word: string, space: string) => (dbMod.sqlite.prepare(
  'SELECT f.id FROM oracle_fts f JOIN oracle_documents d ON d.id = f.id WHERE oracle_fts MATCH ? AND d.tenant_id <> ?').all(word, space) as { id: string }[]).map((r) => r.id);
