import { expect, test } from 'bun:test';
import { TypesTable } from '../ContentTypes';
import { render, type } from './kit';

test('the base row comes first, with its total of fields, even when the server lists it last', () => {
  const html = render(<TypesTable locale="en" types={[
    type({ key: 'decision', own: ['status'], fields: { status: { kind: 'term' } } }),
    type({ key: 'memory', extends: null, fields: { a: { kind: 'text' }, b: { kind: 'text' }, c: { kind: 'text' } } }),
  ]} />);
  expect(html.indexOf('data-type="memory"')).toBeGreaterThan(-1);
  expect(html.indexOf('data-type="memory"')).toBeLessThan(html.indexOf('data-type="decision"'));
  expect(html).toContain('Memory · base');
  expect(html).toContain('>3<');      // the base shows its total
  expect(html).toContain('>+1<');     // a type shows only its own
  expect(html).toContain('href="/settings/content-types/decision"');
});
