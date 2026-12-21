/** The avatar row is a radiogroup: Everything first with the all-spaces glyph, one radio per space, only the chosen one checked and ringed. */
import { expect, test } from 'bun:test';
import { drawRow, radios } from './space-kit';

test('Everything first, each space a radio, the chosen one aria-checked with the accent ring', () => {
  const html = drawRow('tenant:nat');
  expect(html).toContain('role="radiogroup"');
  const tags = radios(html);
  expect(tags.map((tag) => /data-space="([^"]+)"/.exec(tag)?.[1])).toEqual(['all', 'self', 'tenant:nat', 'tenant:arthur-visions', 'tenant:laris', 'tenant:nsm', 'tenant:phonebooth']);
  expect(tags.filter((tag) => tag.includes('aria-checked="true"')).map((tag) => /data-space="([^"]+)"/.exec(tag)?.[1])).toEqual(['tenant:nat']);
  expect(tags.filter((tag) => tag.includes('ring-2 ring-accent')).length).toBe(1);
  expect(tags[2]).toContain('ring-2 ring-accent');
  // only the chosen one is in the tab order (roving tab stop)
  expect(tags.filter((tag) => tag.includes('tabindex="0"')).length).toBe(1);
  expect(tags[2]).toContain('tabindex="0"');
});
