// Each row: repo name, org + clones + links out, own notes, indexed, a bar with the share from clones, the top three areas.
import { expect, test } from 'bun:test';
import { drawVaults } from './kit';

const row = (html: string, repo: string) => html.split('role="row"').find((r) => r.includes(`data-vault="github.com/acme/${repo}"`)) ?? '';

test('a noisy vault: name, meta, lanes and amber share', () => {
  const r = row(drawVaults(), 'noisy-oracle');
  expect(r).toContain('>noisy-oracle<');
  expect(r).toContain('acme · 4 clones · 2 links out');
  expect(r).toContain('data-lane="own"');
  expect(r).toMatch(/data-lane="own"[^>]*>100</);
  expect(r).toMatch(/data-lane="indexed"[^>]*>1,000</);
  expect(r).toMatch(/text-\[#F5A524\][^>]*>90%</);
  expect(r).toContain('width:90%');
  expect(r).toContain('learnings 60 · lab 30 · writing 10');
  expect(r).not.toContain('inbox 1');
});

test('a clean vault shows 0% in green with an empty bar', () => {
  const r = row(drawVaults(), 'clean-oracle');
  expect(r).toMatch(/text-\[#34D399\][^>]*>0%</);
  expect(r).toContain('width:0%');
});

test('rows come in the sort order given: indexed, biggest first', () => {
  const html = drawVaults();
  const order = ['noisy-oracle', 'mixed-oracle', 'clean-oracle', 'fresh-oracle'].map((r) => html.indexOf(`data-vault="github.com/acme/${r}"`));
  expect([...order].sort((a, b) => a - b)).toEqual(order);
});
