/**
 * Header: "+N" sits OUTSIDE the strip that scrolls, so it is always in view. Inside it, at 1280 the header row had room
 * for about six avatars and "+N" was scrolled out of sight. The strip hides its scrollbar with `!`: index.css gives every
 * element `scrollbar-width: thin` unlayered, which beat the plain utility and drew a bar under the header.
 */
import { expect, test } from 'bun:test';
import { SCROLLER } from '../SpaceAvatars';
import { drawRow, many } from './space-kit';

test('"+N" comes after the scrolling strip closes, not inside it', () => {
  const html = drawRow('all', many(9), false);
  expect(html.indexOf('data-space-scroller')).toBeGreaterThan(-1);
  // the strip and the radiogroup inside it both close before "+N" opens
  const between = html.slice(html.indexOf('role="radiogroup"'), html.indexOf('data-space-more'));
  expect(between.match(/<\/div>/g)?.length).toBe(2);
});

test('the strip hides its scrollbar against the global thin scrollbar', () => {
  expect(SCROLLER.split(' ')).toContain('[scrollbar-width:none]!');
});
