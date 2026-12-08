import { expect, test } from 'bun:test';
import { setFrontmatterTier } from '@/tiers/frontmatter-write.ts';
import { parseFrontmatterString } from '@/indexer/frontmatter.ts';

test('a note without frontmatter gets a block and keeps its body', () => {
  const out = setFrontmatterTier('# Title\n\nbody\n', 'pattern')!;
  expect(out).toBe('---\ntier: pattern\n---\n# Title\n\nbody\n');
  expect(parseFrontmatterString(out, ['tier'])).toBe('pattern');
});

test('an existing tier: line is replaced in place, never duplicated; other keys and body untouched', () => {
  const text = '---\nid: a\ntier: bible\ntags: [x]\n---\n\n# T\n\nbody ---\n';
  const out = setFrontmatterTier(text, 'dream')!;
  expect(out).toBe('---\nid: a\ntier: dream\ntags: [x]\n---\n\n# T\n\nbody ---\n');
  expect(out.match(/^tier:/gm)).toHaveLength(1);
});

test('a frontmatter block without a tier line gets one appended inside the block', () => {
  expect(setFrontmatterTier('---\nid: a\n---\nbody', 'retro')).toBe('---\nid: a\ntier: retro\n---\nbody');
});

test('a block that never closes, or uses CRLF, is not edited (the caller writes an override instead)', () => {
  expect(setFrontmatterTier('---\nid: a\nbody without end', 'retro')).toBeNull();
  expect(setFrontmatterTier('---\r\nid: a\r\n---\r\nbody', 'retro')).toBeNull();
});
