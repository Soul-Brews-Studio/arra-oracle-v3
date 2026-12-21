// 390 px (live, 2026-12-21): the subtitle under "Connect my AI" was cut with "…" and an empty row sat between it and the
// first card. The shared PageHeader now lets the subtitle wrap and draws no empty tab row in the sidebar chrome.
import { expect, test } from 'bun:test';
import { drawConnect } from './kit';

const markup = drawConnect();

test('the subtitle wraps (no truncate, no fixed one-line height) and no empty tab row comes before the first card', () => {
  const subtitle = /<p[^>]*data-page-subtitle[^>]*>/.exec(markup)?.[0] ?? '';
  expect(subtitle).not.toBe('');
  expect(subtitle).not.toMatch(/\btruncate\b/);
  expect(subtitle).not.toMatch(/[\s"]h-6[\s"]/);
  expect(subtitle).toMatch(/\bbreak-words\b/);
  expect(markup).not.toContain('data-page-tabs');
});
