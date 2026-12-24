// The Knowledge Feed (Nat 2026-12-21): a reading column with the title, one filter row, and a card per note, newest first.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { draw } from '../../../components/__tests__/mode-kit';
import { LogCard } from '../../../components/LogCard';
import { FIXTURE, drawFeed } from './kit';

test('the title, its one line, and the filter row All / Principles / Learnings / Retros', () => {
  const markup = drawFeed();
  expect(markup).toContain('Knowledge Feed');
  expect(markup).toContain('Browse Oracle&#x27;s indexed knowledge');
  const filters = [...markup.matchAll(/data-feed-filter="([a-z]+)"[^>]*>([^<]*)</g)].map((m) => [m[1], m[2]]);
  expect(filters).toEqual([['all', 'All'], ['principle', 'Principles'], ['learning', 'Learnings'], ['retro', 'Retros']]);
});

test('a card per note in the order the server sent: title, preview, concept chips', () => {
  const markup = drawFeed();
  const at = ['Newest learning', 'A middle principle', 'Oldest retro'].map((title) => markup.indexOf(title));
  expect(at.every((i) => i > 0)).toBe(true);
  expect(at).toEqual([...at].sort((a, b) => a - b));
  expect(markup).toContain('Body of Newest learning');
  expect(markup).toContain('>nothing-is-deleted<');
  expect(markup.match(/href="\/doc\//g)).toHaveLength(3);
});

test('the active filter is the pressed one', () => {
  expect(drawFeed({ type: 'retro' })).toMatch(/aria-selected="true"[^>]*data-feed-filter="retro"|data-feed-filter="retro"[^>]*aria-selected="true"/);
});

test('a phone does not scroll sideways: the feed card wraps long words and clamps its preview to two lines', () => {
  // CSS modules have no class names under bun test, so the rule is read from the stylesheet
  const css = readFileSync(new URL('../../../components/LogCard.module.css', import.meta.url), 'utf8');
  const rule = css.slice(css.indexOf('.feedCard'), css.indexOf('/* Score visualization */'));
  expect(rule).toContain('overflow-wrap: anywhere');
  expect(rule).toContain('-webkit-line-clamp: 2');
});

test('the Search card is not the feed card (Advanced Search looks as before)', () => {
  const plain = draw(createElement(LogCard, { doc: FIXTURE[0] }), '/search');
  const feed = draw(createElement(LogCard, { doc: FIXTURE[0], feed: true }), '/feed');
  expect(feed).not.toBe(plain);
});
