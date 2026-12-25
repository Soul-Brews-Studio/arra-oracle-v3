// Which area a file inside ψ belongs to, and which directory is a clone: ψ/learn/<org>/<repo>/origin is the source tree
// /learn studies, counted and never walked (src/indexer/vault-scan.ts).
import { expect, test } from 'bun:test';
import { areaOf, isClonePath } from '@/indexer/vault-scan.ts';

test('memory areas keep their sub-folder', () => {
  expect(areaOf('memory/learnings/2026-12-01_x.md')).toBe('memory/learnings');
  expect(areaOf('memory/retrospectives/2026-12/01/x.md')).toBe('memory/retrospectives');
  expect(areaOf('memory/resonance/a.md')).toBe('memory/resonance');
});

test('learn notes, security-corpus, top-level areas, other folders and the ψ root', () => {
  expect(areaOf('learn/laris-co/pulse/2026-12-01/1200_ARCHITECTURE.md')).toBe('learn');
  expect(areaOf('learn/security-corpus/x/y.md')).toBe('learn/security-corpus');
  expect(areaOf('writing/books/a/01.md')).toBe('writing');
  expect(areaOf('inbox/handoff/a.md')).toBe('inbox');
  expect(areaOf('something/else.md')).toBe('other');
  expect(areaOf('README.md')).toBe('ψ root');
});

test('a clone is exactly learn/<org>/<repo>/origin', () => {
  expect(isClonePath('learn/laris-co/pulse/origin')).toBe(true);
  expect(isClonePath('learn/laris-co/pulse/origin/docs')).toBe(false);
  expect(isClonePath('learn/laris-co/pulse')).toBe(false);
  expect(isClonePath('writing/a/b/origin')).toBe(false);
});
