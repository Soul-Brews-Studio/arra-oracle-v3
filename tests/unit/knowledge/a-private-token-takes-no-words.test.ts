// The second column of the table in a-private-token-takes-no-file.test.ts. There a private space NAMES somebody's file, here it stores the same
// WORDS: an agent that quotes a shared note whole into its own does that by accident. Whatever way it takes, and whichever of its notes it
// changes, the owner reads his file, finds it and indexes it as before (src/indexer/note-words.ts).
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { headersOf, learnIn, longText, reindex } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { toolContext } from '@tests/_support/note-writers-kit.ts';
import { clear, dbMod, fileOf, oldNote, repoRoot, runWithTenant, write } from '@tests/_support/move-notes-kit.ts';
import { refreshClosed } from '@/indexer/closed-notes.ts';
import { createHostDocuments } from '@/plugins/sdk/documents.ts';
import { handleHandoff } from '@/tools/handoff.ts';
import { handleOracleResearchNote } from '@/tools/oracle.ts';
import { handleSupersede } from '@/tools/supersede.ts';
import { handleTierTool } from '@/tools/tier-tool.ts';
import { handleTrace } from '@/tools/trace.ts';

const { sqlite } = dbMod, { handleLearn } = await import('@/tools/learn.ts'), { importVaultDocuments, parseVaultJsonExport } = await import('@/cli/commands/import.ts');
const host = createHostDocuments({ search: false, get: false, list: false, learn: true, supersede: true, index: true, put: true });
const relic = headersOf('relic'), WORD = 'thistledown', NAME = 'memory/learnings/2026-12-04_tide-table.md', DAY = 86_400_000;
/** Whose file it is: the default space's, or that of another private space, which lies in its own folder. */
let owner = 'default', FILE = `ψ/${NAME}`;
beforeEach(() => { process.env.ORACLE_PRIVATE_SPACES = 'relic,vesper'; });
/** The private spaces have had folders of their own for three days. */
const start = () => { clear(); dbMod.setSetting('private_handoffs_before', String(Date.now() - 3 * DAY)); };

const within = async (work: () => unknown) => { try { await runWithTenant('relic', work as () => Promise<unknown>); } catch { /* refused */ } };
/** Notes the private space has already: one its tool wrote into its own folder, one from before in the shared folder, one of those whose file is gone, and one of a line. */
interface Own { fresh: string; old: string; gone: string; brief: string }
const OLD = 'learning_2026-11-01_mole', GONE = 'learning_2026-11-02_vole', BRIEF = 'learning_2026-11-03_newt';

const DOORS: Record<string, (text: string, own: Own) => Promise<void>> = {
  'POST /api/learn': async (pattern) => { await call('POST', '/api/learn', { pattern }, relic); },
  'POST /api/doc': async (content) => { await call('POST', '/api/doc', { type: 'learning', content }, relic); },
  'POST /api/handoff': async (content) => { await call('POST', '/api/handoff', { content }, relic); },
  'POST /api/research/note': async (recommendation) => { await call('POST', '/api/research/note', { title: 'tides', recommendation }, relic); },
  'POST /api/traces': async (text) => { await call('POST', '/api/traces', { query: 'tides', foundLearnings: [text] }, relic); },
  'oracle_learn': (pattern) => within(() => handleLearn(toolContext(), { pattern } as never)),
  'oracle_trace': (text) => within(() => handleTrace({ query: 'tides', foundLearnings: [text] } as never)),
  'oracle_handoff': (content) => within(() => handleHandoff(toolContext(), { content } as never)),
  'oracle_research_note': (recommendation) => within(() => handleOracleResearchNote(toolContext(), { title: 'tides', recommendation })),
  'the remember tool of a tier': (text) => within(() => handleTierTool(toolContext(), 'remember', { text, said_by: 'ann' } as never)),
  'host.documents.learn': (pattern) => within(() => host.learn!({ pattern })),
  'host.documents.put': (content) => within(() => host.put!([{ id: 'tides', type: 'learning', content }])),
};
for (const which of ['fresh', 'old', 'gone'] as const) for (const [method, route, field] of [['PATCH', '/api/doc', 'content'], ['PUT', '/api/learn', 'pattern']] as const)
  DOORS[`${method} ${route}/<its ${which} note>`] = async (text, own) => { await call(method, `${route}/${encodeURIComponent(own[which])}`, { [field]: text }, relic); };
// What replaced a note goes into the head of its file, and what is left of a deleted one is its row without words.
for (const which of ['old', 'brief', 'gone'] as const) Object.assign(DOORS, {
  [`the reason, POST /api/supersede/document of its ${which} note`]: async (reason, own) => { await call('POST', '/api/supersede/document', { oldId: own[which], newId: own.fresh, reason }, relic); },
  [`the reason, oracle_supersede of its ${which} note`]: (reason, own) => within(() => handleSupersede(toolContext(), { oldId: own[which], newId: own.fresh, reason } as never)),
  [`the reason, PUT /api/learn/<its ${which} note>`]: async (supersededReason, own) => { await call('PUT', `/api/learn/${own[which]}`, { supersededBy: own.fresh, supersededReason }, relic); },
  [`the reason, PUT /api/learn/<its ${which} note>, then DELETE`]: async (supersededReason, own) => { await call('PUT', `/api/learn/${own[which]}`, { supersededReason }, relic); await call('DELETE', `/api/learn/${own[which]}`, undefined, relic); },
  [`the concepts, DELETE /api/learn/<its ${which} note>, then PUT`]: async (text, own) => { await call('DELETE', `/api/learn/${own[which]}`, undefined, relic); await call('PUT', `/api/learn/${own[which]}`, { concepts: text.split('\n') }, relic); },
} satisfies typeof DOORS);
DOORS['PATCH /api/doc, then arra-cli import says the note is old and its file is elsewhere'] = async (text, own) => {
  await DOORS['PATCH /api/doc/<its fresh note>']!(text, own);
  importVaultDocuments({ db: dbMod.db } as never, parseVaultJsonExport(JSON.stringify({ format: 'json', version: 1, tables: { oracleDocuments: [
    { id: own.fresh, tenantId: 'relic', type: 'learning', sourceFile: 'ψ/memory/learnings/2020-01-01_none.md', concepts: '[]', createdAt: 1, updatedAt: 1, indexedAt: 1, createdBy: 'oracle_learn' }] } })));
};

const BODY = `# Tide table\n\n${Array.from({ length: 60 }, (_, i) => `Row ${i} of the ${WORD} tide table is a line that is long enough to be known again.`).join('\n')}\n\n## Later\n\nand the ${WORD} rest of it\n`;
const full = () => fs.readFileSync(path.join(repoRoot, FILE), 'utf-8');
const age = (days: number) => { const when = new Date(Date.now() - days * DAY); fs.utimesSync(path.join(repoRoot, FILE), when, when); };
/** A state of the owner's file; what comes back is done after the door. */
const STATES: Record<string, (days: number) => Promise<() => void | Promise<void>>> = {
  'indexed': async (days) => { write(FILE, BODY); age(days); await reindex(owner); return () => {}; },
  'not indexed yet': async (days) => { write(FILE, BODY); age(days); return () => {}; },
  'indexed, then written anew by hand': async (days) => { write(FILE, `# Tide table\n\nan earlier ${WORD} state, one line\n`); await reindex(owner); write(FILE, BODY); age(days); return () => {}; },
  'not indexed yet, and its head is edited afterwards': async (days) => { write(FILE, BODY); age(days); return () => { write(FILE, `---\ntags: [tides]\n---\n\n${BODY}`); }; },
};
const rows = () => sqlite.query('SELECT id, source_file FROM oracle_documents WHERE tenant_id = ? ORDER BY id').all(owner);
const seen = () => { refreshClosed(sqlite, repoRoot); return shownTo(owner, FILE, [], WORD); };

for (const whose of ['default', 'vesper']) for (const [state, make] of Object.entries(STATES)) for (const days of [0, 2]) test(`a file of ${whose === 'default' ? 'the default space' : 'another private space'}, ${state}, ${days ? 'two days old' : 'written just now'}: no words of a private space close it`, async () => {
  [owner, FILE] = [whose, whose === 'default' ? `ψ/${NAME}` : `ψ/tenants/${whose}/${NAME}`];
  const closed: string[] = [];
  for (const [door, go] of Object.entries(DOORS)) {
    start();
    oldNote(OLD, longText('mole')); oldNote(GONE, longText('vole')); fs.unlinkSync(path.join(repoRoot, fileOf(GONE)));
    oldNote(BRIEF, '# Newt\n\nthe newt sleeps\n');
    const own = { fresh: await learnIn('relic', longText('shrew')), old: OLD, gone: GONE, brief: BRIEF };
    const after = await make(days), before = [await seen(), rows()];
    expect(before[0]).toContain('GET /api/file');
    for (const text of new Set([full(), BODY.trim()])) await go(text, own);
    await after();
    const now = [await seen(), rows()];
    if (JSON.stringify(now) !== JSON.stringify(before)) closed.push(`${door}: ${JSON.stringify(now[0])}`);
    await reindex(owner);
    const later = await seen();
    if (!['GET /api/file', 'search', 'list'].every((way) => later.includes(way))) closed.push(`${door}, and the owner's next run: ${JSON.stringify(later)}`);
  }
  expect(closed).toEqual([]);
}, 60_000);
