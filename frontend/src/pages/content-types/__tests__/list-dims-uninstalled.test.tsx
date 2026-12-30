import { expect, test } from 'bun:test';
import { TypesTable } from '../ContentTypes';
import { render, type } from './kit';

test('a type of a plugin that is not installed is dimmed; an installed one is not', () => {
  const html = render(<TypesTable locale="en" types={[type({ key: 'memory', extends: null }), type({ key: 'person', installed: false }), type({ key: 'decision' })]} />);
  const row = (key: string) => html.split('<tr ').find((chunk) => chunk.includes(`data-type="${key}"`)) ?? '';
  expect(row('person')).toContain('data-dimmed="true"');
  expect(row('person')).toContain('opacity-45');
  expect(row('decision')).not.toContain('data-dimmed');
  expect(row('memory')).not.toContain('opacity-45');
});
