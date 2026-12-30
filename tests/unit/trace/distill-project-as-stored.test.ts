// Trace distill: the learning's project is the trace's own project, read through the one project rule. A value that may
// be a project is stored as the server-side writer always stored it, the value lowercased; one that may not is dropped
// and the learning is still written.
import { expect, test } from 'bun:test';
import { dbMod, read, row } from '@tests/_support/note-writers-kit.ts';

const { distillTraceAwakening } = await import('@/trace/distill.ts');
const now = Date.now();
const CASES: Array<[string, string | null]> = [
  ['/Users/n/Code/github.com/O/R', '/users/n/code/github.com/o/r'], ['/Users/n/Code/github.com/O/R/', '/users/n/code/github.com/o/r/'], ['O/R', 'o/r'],
  ['github.com/O/R', 'github.com/o/r'], ['https://github.com/O/R', 'https://github.com/o/r'], ['my-project', 'my-project'],
  ['../../x', null], ['a//b', null], ['a\\b', null], ['a/b\nc', null],
];

test.each(CASES.map(([project, stored], n) => [n, project, stored] as const))('trace project case %i (%p) is distilled with project %p', (n, project, stored) => {
  const traceId = `trace-project-${n}`;
  dbMod.db.insert(dbMod.traceLog).values({ traceId, query: `query ${n}`, project, createdAt: now, updatedAt: now }).run();
  const result = distillTraceAwakening({ traceId, awakening: `The lesson of trace ${n} stands on its own.` });
  expect(result).toMatchObject({ success: true, status: 'distilled' });
  const learned = row(result.learningId!)!;
  expect(learned.project).toBe(stored);
  expect(read(learned.source_file)).toContain(`The lesson of trace ${n} stands on its own.`);
});
