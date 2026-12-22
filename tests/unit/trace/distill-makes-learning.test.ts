// Trace distill: distilling a trace writes one learning, a file under ψ/memory/learnings with its row. The distill
// names the lesson, never a file.
import { expect, test } from 'bun:test';
import { dbMod, read, row, rowCount, textOf } from '@tests/_support/note-writers-kit.ts';

const { distillTraceAwakening } = await import('@/trace/distill.ts');
const now = Date.now();
dbMod.db.insert(dbMod.traceLog).values({ traceId: 'trace-writers', query: 'who writes notes', project: 'github.com/acme/widgets', createdAt: now, updatedAt: now }).run();

test('a distill stores a learning row and its file under ψ/memory/learnings', () => {
  const result = distillTraceAwakening({ traceId: 'trace-writers', awakening: 'Every writer keeps its own path.' });
  expect(result).toMatchObject({ success: true, status: 'distilled' });
  const stored = row(result.learningId!)!;
  expect(stored).toMatchObject({ type: 'learning', project: 'github.com/acme/widgets', created_by: 'oracle_learn' });
  expect(stored.source_file).toMatch(/^ψ\/memory\/learnings\/\d{4}-\d{2}-\d{2}_[^/]+\.md$/);
  expect(read(stored.source_file)).toContain('Every writer keeps its own path.');
  expect(textOf(stored.id)).toContain('Every writer keeps its own path.');
});

test('a second distill of the same trace answers the first learning and writes no other', () => {
  const before = rowCount();
  const again = distillTraceAwakening({ traceId: 'trace-writers', awakening: 'Another lesson.' });
  expect(again).toMatchObject({ success: true, alreadyDistilled: true });
  expect(rowCount()).toBe(before);
});
