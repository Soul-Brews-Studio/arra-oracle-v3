// #3179: the picker is the height of the search input beside it, and on a 390 px phone it sits under the input
// (or shrinks): as wide as its cell, never a fixed pixel width.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { UI } from '@ui-oracle/shared-ui';
import { ModelSelect } from '../ModelPicker';

const select = renderToStaticMarkup(<ModelSelect options={[{ value: 'bge-m3', label: 'bge-m3 · 703' }]} value="bge-m3" onChange={() => {}} label="Embedding model" className="sm:w-56 sm:shrink-0" />);
const classes = (/class="([^"]*)"/.exec(select)?.[1] ?? '').split(/\s+/);
const page = (rel: string) => readFileSync(join(import.meta.dir, '..', '..', '..', 'pages', rel), 'utf8');

test('same control size as the input: daisyUI sm (32 px) on both', () => {
  expect(classes).toContain('select');
  expect(classes).toContain('select-sm');
  expect(UI.input.split(' ')).toContain('input-sm');
});

test('it fills its cell and may shrink; no pixel width of its own', () => {
  expect(classes).toContain('w-full');
  expect(classes).toContain('min-w-0');
  expect(classes.filter((c) => /px\]/.test(c))).toEqual([]);
});

test('Search: the model choice is its own row of boxes above the box, wrapping', () => {
  const src = page('Search.tsx');
  expect(src).toContain('className="mb-4 flex min-w-0 flex-col gap-2" data-model-row');
  expect(src.indexOf('<ModelCards')).toBeLessThan(src.indexOf('<form onSubmit'));
});

test('Vector Query tab: one column below md, a 16rem cell from md up', () => {
  expect(page('vector/VectorSearch.tsx')).toContain('className="grid gap-2 md:grid-cols-[minmax(0,1fr)_16rem_auto]"');
});

test('it has an accessible name, since no visible label sits beside it', () => {
  expect(select).toContain('aria-label="Embedding model"');
});
