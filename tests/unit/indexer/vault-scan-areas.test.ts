// Which area a file inside ψ belongs to, and which files are noise: ψ/learn/<org>/<repo>/origin/** is a cloned source tree
// (/learn studies another repo there), not knowledge (src/indexer/vault-scan.ts).
import { expect, test } from 'bun:test';
import { areaOf } from '@/indexer/vault-scan.ts';

test('memory areas keep their sub-folder', () => {
  expect(areaOf('memory/learnings/2026-12-01_x.md')).toEqual({ area: 'memory/learnings', noise: false });
  expect(areaOf('memory/retrospectives/2026-12/01/x.md')).toEqual({ area: 'memory/retrospectives', noise: false });
  expect(areaOf('memory/resonance/a.md')).toEqual({ area: 'memory/resonance', noise: false });
});

test('learn: own notes are learn, a clone under origin/ is noise, security-corpus stands apart', () => {
  expect(areaOf('learn/laris-co/pulse/2026-12-01/1200_ARCHITECTURE.md')).toEqual({ area: 'learn', noise: false });
  expect(areaOf('learn/laris-co/pulse/origin/README.md')).toEqual({ area: 'learn/origin', noise: true });
  expect(areaOf('learn/laris-co/pulse/origin/docs/a/b.md')).toEqual({ area: 'learn/origin', noise: true });
  expect(areaOf('learn/security-corpus/x/y.md')).toEqual({ area: 'learn/security-corpus', noise: false });
});

test('top-level areas, other folders, and files at the ψ root', () => {
  expect(areaOf('writing/books/a/01.md').area).toBe('writing');
  expect(areaOf('inbox/handoff/a.md').area).toBe('inbox');
  expect(areaOf('lab/x/y.md').area).toBe('lab');
  expect(areaOf('something/else.md').area).toBe('other');
  expect(areaOf('README.md').area).toBe('ψ root');
});
