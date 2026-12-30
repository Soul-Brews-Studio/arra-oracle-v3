/** #3369: the found lists link /doc/<id> for every path the server resolved, and Search for the rest. */
import { expect, test } from 'bun:test';
import { draw, trace } from './kit';
import { FoundItems } from '../FoundItems';

test('a resolved learning path links its document; an unresolved retro links a Search', () => {
  const learning = 'ψ/memory/learnings/2026-12-21_x.md';
  const retro = 'ψ/memory/retrospectives/2026-12/21/r.md';
  const html = draw(<FoundItems trace={trace('t', { foundLearnings: [learning], foundRetrospectives: [retro] })} docIds={{ [learning]: 'learning_2026-12-21_x' }} />);
  expect(html).toContain('href="/doc/learning_2026-12-21_x"');
  expect(html).toContain('data-doc-search="r"');
});
