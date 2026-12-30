/** #3369: the source_file forms one found path is looked up under, and the paths a trace found, once each. */
import { expect, test } from 'bun:test';
import { foundPaths, sourceFileCandidates } from '@/trace/doc-ids.ts';

test('a checkout path is tried as written, project-first, and from ψ/ on', () => {
  expect(sourceFileCandidates('/Users/x/Code/github.com/acme/repo/ψ/memory/learnings/a.md')).toEqual([
    '/Users/x/Code/github.com/acme/repo/ψ/memory/learnings/a.md',
    'github.com/acme/repo/ψ/memory/learnings/a.md',
    'ψ/memory/learnings/a.md',
  ]);
  expect(sourceFileCandidates('./ψ/memory/learnings/a.md')).toEqual(['ψ/memory/learnings/a.md']);
});

test('found paths: files, learnings, retros and resonance, once each, blanks dropped', () => {
  expect(foundPaths({
    foundFiles: [{ path: 'a.md', type: 'other' }, { path: ' ', type: 'other' }],
    foundLearnings: ['b.md', 'a.md'],
    foundRetrospectives: ['c.md'],
    foundResonance: ['d.md'],
  })).toEqual(['a.md', 'b.md', 'c.md', 'd.md']);
});
