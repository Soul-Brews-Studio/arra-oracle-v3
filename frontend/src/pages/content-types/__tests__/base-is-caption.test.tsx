import { expect, test } from 'bun:test';
import { BaseCaption, TypesTable } from '../ContentTypes';
import { render, type } from './kit';

const types = [
  type({ key: 'decision', own: ['status'], fields: { status: { kind: 'term' } } }),
  type({ key: 'memory', extends: null, fields: { a: { kind: 'text' }, b: { kind: 'text' }, c: { kind: 'text' } } }),
];

test('the base type is one muted caption above the table, not a row, and has no toggle', () => {
  const caption = render(<BaseCaption types={types} />);
  expect(caption).toContain('Every type extends Memory (base): 3 fields');
  const table = render(<TypesTable locale="en" types={types} onToggle={() => {}} />);
  expect(table).not.toContain('data-type="memory"');
  expect(table).not.toContain('Memory · base');
  expect(table).toContain('data-type="decision"');
  expect(table).toContain('>+1<'); // a type shows only its own fields
  expect(table.match(/role="switch"/g)?.length).toBe(1); // one row, one switch
});
