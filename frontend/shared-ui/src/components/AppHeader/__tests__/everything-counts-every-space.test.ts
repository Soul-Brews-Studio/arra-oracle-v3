/**
 * "Everything" counts the notes of every space it stands for, organisations included. 2026-12-21: the menu said
 * "Everything" = "This machine" while the organisations held most of the notes: the count summed this machine's own
 * spaces only.
 */
import { expect, test } from 'bun:test';
import { buildSpaceOptions } from '../space-options';
import { ORGS, OWN } from './space-kit';

test('Everything = this machine + every organisation (500 + 1200 + 300 + 1 + 1 + 1 = 2003)', () => {
  const [all, ...rest] = buildSpaceOptions(OWN, ORGS, 'Everything');
  expect(all).toMatchObject({ id: 'all', label: 'Everything', docs: 2003, role: null });
  expect(rest.map((s) => s.id)).toEqual(['self', ...ORGS.map((o) => o.id)]);
});
