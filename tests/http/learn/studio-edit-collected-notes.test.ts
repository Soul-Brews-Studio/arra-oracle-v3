// Studio's Edit panel on the notes the collectors store: a handoff under ψ/inbox (root and project folder), a crew
// member's file, a note under the root's own ψ/learn and a mined note. Each row is made by its own writer here (a
// reindex, a mine run), opened with GET and saved with the body Studio's form helpers build: 200, and the row keeps its
// file, its writer and its space.
import { expect, test } from 'bun:test';
import path from 'node:path';
import { repoRoot, routesOf, row, rowsOf, textOf, write } from '@tests/_support/note-writers-kit.ts';
import { formFromEntry, notePayload } from '../../../frontend/src/pages/learn/learnModel.ts';

const { default: learnRoutes } = await import('@/routes/learn/routes.gen.ts');
const { default: knowledgeRoutes } = await import('@/routes/knowledge/routes.gen.ts');
const { runOracleReindex } = await import('@/indexer/runner.ts');
const { mineFolder } = await import('@/indexer/mine.ts');
const call = routesOf(learnRoutes);

const handoff = await routesOf(knowledgeRoutes)('POST', '/api/handoff', { content: '# Handoff\n\nThe ledger is with Omar.', slug: 'ledger' });
const FILES = [
  handoff.body.file as string,
  'github.com/acme/widgets/ψ/inbox/handoff/2026-12-01_09-30_gear-swap.md',
  'ψ/crew/omar/CLAUDE.md',
  'ψ/learn/acme/gears/2026-12-01_overview.md',
  'mine/field-notes/bench/gears.md',
];
write(FILES[1], '# Gear swap handoff\n\nThe third gear is on the bench.\n');
write(FILES[2], '# Omar\n\nOmar keeps the gear ledger.\n');
write(FILES[3], '# Gears overview\n\nThe gear train has four stages.\n');
write('field-notes/bench/gears.md', '# Gears\n\nThe bench holds four gears.\n');
expect((await runOracleReindex({ repoRoot, backup: false })).ok).toBe(true);
await mineFolder({ dir: path.join(repoRoot, 'field-notes'), dbPath: process.env.ORACLE_DB_PATH });

test.each(FILES)('the note at %s is opened in the Edit panel and saved', async (file) => {
  const [before] = rowsOf(file);
  expect(before, `no row for ${file}`).toBeDefined();
  const opened = await call('GET', `/api/learn/${before.id}`);
  expect(opened.status, JSON.stringify(opened.body)).toBe(200);
  const edited = { ...formFromEntry(opened.body), content: 'Saved from the Edit panel.', concepts: 'studio' };
  const res = await call('PUT', `/api/learn/${before.id}`, notePayload(edited, 'principle'));
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(row(before.id)).toMatchObject({ source_file: file, tier: 'principle', concepts: '["studio"]', created_by: before.created_by, tenant_id: before.tenant_id, project: before.project });
  expect(textOf(before.id)).toContain('Saved from the Edit panel.');
});
