// Under "Everything" (#3299) every Feed card and search hit says which space its note came from: a small space chip
// with the tenant's name ("This machine" for the default tenant). A note read from one space carries no tenant: no chip.
import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { draw } from '../../../components/__tests__/mode-kit';
import { LogCard } from '../../../components/LogCard';
import { note } from './kit';

const chip = (markup: string) => /data-space="([^"]+)"[^>]*>([^<]*)</.exec(markup)?.slice(1);

test('a note from an organisation shows that organisation, on the Feed card and on the search hit', () => {
  const doc = note('o-1', 'learning', 'From an organisation', { tenant: 'blue-river' });
  expect(chip(draw(createElement(LogCard, { doc, feed: true }), '/feed'))).toEqual(['blue-river', 'blue-river']);
  expect(chip(draw(createElement(LogCard, { doc }), '/search'))).toEqual(['blue-river', 'blue-river']);
});

test('the default tenant reads "This machine"', () => {
  const doc = note('d-1', 'learning', 'From here', { tenant: 'default' });
  expect(chip(draw(createElement(LogCard, { doc, feed: true }), '/feed'))).toEqual(['default', 'This machine']);
});

test('a note read from one space has no chip', () => {
  expect(draw(createElement(LogCard, { doc: note('p-1', 'learning', 'Plain') }), '/feed')).not.toContain('data-space=');
});
