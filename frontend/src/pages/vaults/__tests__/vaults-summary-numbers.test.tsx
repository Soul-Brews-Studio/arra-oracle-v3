// The four big numbers at the top: own notes, indexed for them, the share from clones, links out.
import { expect, test } from 'bun:test';
import { drawVaults } from './kit';

const big = (markup: string, label: string) => new RegExp(`data-summary="${label.replace(/[()]/g, '\\$&')}"[^>]*><div[^>]*>([^<]*)<`).exec(markup)?.[1];

test('the summary shows the scan totals', () => {
  const html = drawVaults();
  expect(big(html, 'own notes')).toBe('160');
  expect(html).toContain('· 4 vaults');
  expect(big(html, 'indexed for them')).toBe('1,140');
  expect(big(html, 'of those came from clones (920)')).toBe('81%');
  expect(big(html, 'links out')).toBe('2');
  expect(html).toContain('not followed');
});

test('the header names the roots and when it was scanned', () => {
  const html = drawVaults();
  expect(html).toContain('/opt/Code · /data/all-vaults');
  expect(html).toContain('scanned 7 s ago');
  expect(html).toContain('Scan again');
});
