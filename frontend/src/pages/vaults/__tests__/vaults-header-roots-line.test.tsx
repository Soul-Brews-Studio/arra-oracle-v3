// The scan roots are long absolute paths: they sit on their own line under the header, not in the title row (live on M6,
// 22 Dec: they squeezed "ψ Vaults" and its subtitle into a one-word-wide column). A scan with no noise shows 0% in green.
import { expect, test } from 'bun:test';
import { SCAN, VAULTS, drawVaults } from './kit';

test('the roots line comes after the subtitle and is a paragraph of its own', () => {
  const html = drawVaults();
  const subtitle = html.indexOf('Review, then ingest');
  const roots = html.indexOf('data-scan-roots');
  expect(subtitle).toBeGreaterThan(0);
  expect(roots).toBeGreaterThan(subtitle);
  expect(html).toMatch(/<p[^>]*data-scan-roots/);
});

test('no noise: the clone share is green, not amber', () => {
  const clean = VAULTS.map((v) => ({ ...v, noiseIndexed: 0 }));
  const html = drawVaults({ scan: { ...SCAN, vaults: clean, totals: { ...SCAN.totals, noiseIndexed: 0 } }, rows: clean });
  expect(html).toMatch(/data-summary="of those came from clones \(0\)"[^>]*><div[^>]*color:#34D399/);
});

test('no folders in the answer (the caller is not the owner): the line says when it was scanned, and nothing before it', () => {
  const vaults = VAULTS.map((v) => ({ ...v, root: '', psiDir: '' }));
  const html = drawVaults({ scan: { ...SCAN, roots: [], vaults }, rows: vaults });
  const line = html.match(/<p[^>]*data-scan-roots[^>]*>(.*?)<\/p>/)![0];
  expect(line).not.toContain('title=');
  expect(line.replace(/<[^>]*>/g, '')).toMatch(/^\S[^·]*7[^·]*$/);
  expect(html).toContain('noisy-oracle');
});
