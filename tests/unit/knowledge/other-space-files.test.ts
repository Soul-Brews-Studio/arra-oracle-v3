// Files of a named space, files written before each space had its own folder, and the default space, which stays as it was.
import { expect, test } from 'bun:test';
import { dbMod, exists, repoRoot, seed, write } from '@tests/_support/note-writers-kit.ts';
import { found, headersOf, reindex, runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { READERS, WRITERS, call, leaked } from '@tests/_support/space-files-kit.ts';
import { withoutPrivateFiles } from '@/vault/space-files.ts';

const own = (id: string, space: string) => dbMod.sqlite.prepare('UPDATE oracle_documents SET tenant_id = ? WHERE id = ?').run(space, id);

test('a handoff and a trace learning of a named space go to its own folder; nobody else lists or indexes them', async () => {
  const handoff = await WRITERS['oracle_handoff']!('cedar', 'bramblewick hands over');
  const trace = await WRITERS['a trace learning']!('cedar', 'bramblewick traced');
  expect(handoff.file).toStartWith('ψ/tenants/cedar/inbox/handoff/');
  expect(trace.file).toStartWith('ψ/tenants/cedar/memory/learnings/');
  await reindex();
  expect(leaked('bramblewick', 'cedar')).toEqual([]);
  expect(await READERS['oracle_inbox']!(undefined, '')).not.toContain('bramblewick');
  expect(await READERS['oracle_inbox']!('cedar', '')).toContain('bramblewick');
  expect(await READERS['GET /api/inbox']!('cedar', '')).toContain('bramblewick');
});

test('the default space writes and lists as before', async () => {
  const handoff = await WRITERS['oracle_handoff']!('default', 'daybreak handover');
  expect(handoff.file).toMatch(/^ψ\/inbox\/handoff\/.*_daybreak-handover\.md$/);
  for (const reader of ['oracle_inbox', 'GET /api/inbox']) expect(await READERS[reader]!(undefined, '')).toContain('daybreak');
  expect((await WRITERS['a trace learning']!('default', 'daybreak traced')).file).toBe(`ψ/memory/learnings/${new Date().toLocaleDateString('sv')}_trace-daybreak-traced.md`);
  expect((await WRITERS['POST /api/learn']!('default', 'daybreak learned')).file).toEndWith('_daybreak-learned.md');
});

test('a private file from before the fix is not read, listed or copied, also when default has a row on it', async () => {
  const file = 'ψ/memory/learnings/2026-12-01_oldgate-lesson.md';
  seed({ id: 'learning_2026-12-01_oldgate-lesson', sourceFile: file, createdBy: 'oracle_learn', content: '# Oldgate\n\noldgate text\n', file: true });
  own('learning_2026-12-01_oldgate-lesson', 'relic');
  seed({ id: 'learning_2026-12-01_oldgate-lesson_0', sourceFile: file, createdBy: 'indexer', content: 'an old copy' });
  const trace = 'ψ/memory/learnings/2026-12-01_trace-oldgate.md';
  write(trace, 'oldgate trace text');
  dbMod.db.insert(dbMod.traceLog).values({ traceId: 'old-trace', tenantId: 'relic', query: 'q', foundLearnings: JSON.stringify([trace]), createdAt: 1, updatedAt: 1 }).run();
  for (const who of [undefined, 'default', '*', 'cedar']) for (const path of [file, trace]) {
    for (const reader of ['oracle_read by path', 'GET /api/file']) expect(await READERS[reader]!(who, path)).not.toContain('oldgate');
    expect(await READERS['POST /api/indexer/scan']!(who, path)).not.toContain('oldgate');
  }
  for (const who of [undefined, 'default', '*', 'cedar']) expect(await READERS['oracle_verify']!(who, '')).not.toContain('oldgate');
  expect(await READERS['GET /api/file']!('relic', file)).toContain('oldgate text');
  await reindex();
  expect((dbMod.sqlite.prepare("SELECT count(*) AS n FROM oracle_documents WHERE source_file = ?").get(trace) as { n: number }).n).toBe(0);
  const copied = withoutPrivateFiles(dbMod.sqlite, [file, trace, 'ψ/tenants/relic/inbox/x.md', 'ψ/memory/learnings/free.md'].map((relativePath) => ({ relativePath })));
  expect(copied.map((f) => f.relativePath)).toEqual(['ψ/memory/learnings/free.md']);
});

test('a shared note an old index run gave a private row stays readable for default', async () => {
  const file = 'ψ/memory/learnings/2026-12-02_harbour.md';
  seed({ id: 'learning_2026-12-02_harbour', sourceFile: file, createdBy: 'indexer', content: 'harbour text', file: true });
  own('learning_2026-12-02_harbour', 'relic');
  seed({ id: 'learning_2026-12-02_harbour_0', sourceFile: file, createdBy: 'indexer', content: 'harbour text' });
  expect(await READERS['GET /api/file']!(undefined, file)).toContain('harbour text');
});

test('a private space is refused a file of its choice, and keeps the id of its choice', async () => {
  const refused = await call('POST', '/api/learn', { pattern: 'a choice', sourceFile: 'ψ/memory/learnings/choice.md' }, headersOf('relic'));
  expect(refused.status).toBe(400);
  expect(refused.body.error).toContain('own folder');
  expect(exists('ψ/memory/learnings/choice.md')).toBe(false);
  const made = await call('POST', '/api/learn', { pattern: 'a chosen id', id: 'chosen-id' }, headersOf('relic'));
  expect(made.body.id).toBe('chosen-id');
  expect(made.body.file).not.toContain('chosen');
  expect((await call('PUT', '/api/learn/chosen-id', { sourceFile: 'ψ/memory/learnings/choice.md' }, headersOf('relic'))).status).toBe(400);
});

test('verify in the private space finds its files and marks none as lost', async () => {
  await WRITERS['oracle_learn']!('relic', 'a note to verify');
  const { verifyKnowledgeBase } = await import('@/verify/handler.ts');
  const report = runWithTenant('relic', () => verifyKnowledgeBase({ repoRoot, check: true }));
  expect(report.orphaned.filter((file) => file.startsWith('ψ/tenants/'))).toEqual([]);
  expect(report.counts.healthy + report.counts.drifted).toBeGreaterThan(0);
});

test("a space's own index run reads its own folder, once per note", async () => {
  await WRITERS['a trace learning']!('cedar', 'peppergrove traced');
  const learned = await WRITERS['oracle_learn']!('relic', 'peppergrove learned');
  await reindex('cedar');
  await reindex('relic');
  expect(found('peppergrove', 'cedar').length).toBe(1);
  expect(found('peppergrove', 'relic')).toEqual([learned.id!]);
  await reindex();
  expect(found('peppergrove', 'default')).toEqual([]);
});
