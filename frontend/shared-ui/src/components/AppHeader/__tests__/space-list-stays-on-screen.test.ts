/**
 * The "+N" list hangs from the picker's LEFT edge. Anchored right, it ran about 96 px off the left of the screen from a
 * 280 px sidebar (a 360 px list right-aligned to a 248 px row), cutting off the check mark, the badge and each name.
 * In the sidebar it is exactly the sidebar's width, so the phone drawer (overflow hidden) never clips it either.
 */
import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SpaceMenu } from '../SpaceMenu';
import { many, options } from './space-kit';

const listClass = (wrap: boolean) => {
  const html = renderToStaticMarkup(createElement(SpaceMenu, { options: options(many(9)), currentId: 'all', cursor: 0, onCursor: () => {}, onPick: () => {}, wrap }));
  return (/<ul role="listbox"[^>]*class="([^"]*)"/.exec(html)?.[1] ?? '').split(/\s+/);
};

test('sidebar: the list starts at the row\'s left edge and is exactly the sidebar\'s width', () => {
  const cls = listClass(true);
  expect(cls).toContain('left-0');
  expect(cls).toContain('w-full');
  expect(cls.some((c) => c.startsWith('w-[min(360px'))).toBe(false);
});

test('header: the list starts at the picker\'s left edge, at most 360 px and never wider than the screen', () => {
  const cls = listClass(false);
  expect(cls).toContain('left-0');
  expect(cls).not.toContain('right-0');
  expect(cls).toContain('w-[min(360px,calc(100vw-24px))]');
});
