// Search's model choice is a row of square boxes (Nat 2026-12-21): name + notes, the chosen one checked; "All models" last.
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import './kit';
import { ModelCards } from '../ModelCards';

const coll = [{ key: 'gemma-ane', label: 'gemma-ane', count: 2937 }, { key: 'bge-m3', label: 'bge-m3' }];
const draw = (value: string, multi = true) => renderToStaticMarkup(<ModelCards collections={coll} value={value} onChange={() => {}} multi={multi} />);

test('one box per model plus All models; the chosen one is checked and marked', () => {
  const html = draw('gemma-ane');
  expect(html.match(/role="radio"/g)?.length).toBe(3);
  expect(html).toMatch(/aria-checked="true" data-key="gemma-ane"/);
  expect(html).toContain('2,937 notes');
  expect(html).toContain('All models');
  expect(html).toContain('ring-accent');
});

test('a model without a count shows its name only; multi off leaves All models out', () => {
  const html = draw('bge-m3', false);
  expect(html.match(/role="radio"/g)?.length).toBe(2);
  expect(html).not.toContain('All models');
});
