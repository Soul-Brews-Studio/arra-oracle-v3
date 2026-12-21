// The sticky action bar says how many vaults are picked and their own notes; picked rows are marked; Ingest needs a pick.
import { expect, test } from 'bun:test';
import { pickedTotals } from '../model';
import { VAULTS, drawVaults } from './kit';

test('totals of the picked vaults', () => {
  expect(pickedTotals(VAULTS, new Set(['github.com/acme/noisy-oracle', 'github.com/acme/fresh-oracle']))).toEqual({ count: 2, files: 112 });
});

test('the bar draws the totals, the space choices and the button', () => {
  const html = drawVaults({ picked: new Set(['github.com/acme/noisy-oracle', 'github.com/acme/fresh-oracle']),
    bar: { count: 2, files: 112, spaces: [{ id: 'clinic', name: 'Clinic' }], space: 'default', busy: false, message: null, onSpace() {}, onIngest() {} } });
  expect(html).toContain('2 vaults picked · 112 own notes · clones and links out stay out');
  expect(html).toContain('This machine (default)');
  expect(html).toContain('>Clinic<');
  expect(html).toMatch(/<button[^>]*>Ingest own notes<\/button>/);
  expect(html).not.toMatch(/disabled=""[^>]*>Ingest own notes/);
  expect(html.match(/data-picked="true"/g)?.length).toBe(2);
});

test('with nothing picked the Ingest button is disabled', () => {
  expect(drawVaults()).toMatch(/<button[^>]*disabled=""[^>]*>Ingest own notes<\/button>/);
});
