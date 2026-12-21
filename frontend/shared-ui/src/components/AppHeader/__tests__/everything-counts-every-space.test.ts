/**
 * "Everything" counts the notes of every space it stands for, organisations included. m6, 2026-12-21: the menu said
 * "Everything 659" beside "This machine 659" while the organisations held 2,176 more (sum 2,835): the count summed this
 * machine's own spaces only.
 */
import { expect, test } from 'bun:test';
import { buildSpaceOptions } from '../space-options';
import { ORGS, OWN } from './space-kit';

test('Everything = this machine + every organisation (659 + 1902 + 271 + 1 + 1 + 1 = 2835)', () => {
  const [all, ...rest] = buildSpaceOptions(OWN, ORGS, 'Everything');
  expect(all).toMatchObject({ id: 'all', label: 'Everything', docs: 2835, role: null });
  expect(rest.map((s) => s.id)).toEqual(['self', ...ORGS.map((o) => o.id)]);
});
