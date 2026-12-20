import { expect, test } from 'bun:test';
import { FieldEditRow } from '../FieldEditRow';
import { LockedFieldRows } from '../LockedFieldRows';
import { render } from './kit';

const noop = () => {};
const handlers = { onName: noop, onField: noop, onDelete: noop, drag: { start: noop, over: noop, drop: noop, end: noop, target: false } };

test('an own field has a kind select, switches and a remove button', () => {
  const html = render(<ul><FieldEditRow row={{ id: 'a', name: 'decided_by', saved: true, field: { kind: 'ref', to: 'person', required: true } }} handlers={handlers} /></ul>);
  expect(html).toContain('<select');
  expect(html).toContain('role="switch"');
  expect(html).toContain('decided_by');
  expect(html).toContain('value="person"');
  expect(html).toContain('✕');
});

test('the fields from memory are read-only text: no input, select or button', () => {
  const html = render(<LockedFieldRows names={['said_by', 'veracity']} fields={{ said_by: { kind: 'ref', to: 'person', auto: true }, veracity: { kind: 'term', vocabulary: 'veracity', required: true, index: ['veracity'] } }} />);
  expect(html).toContain('said_by');
  expect(html).toContain('ref → person');
  expect(html).toContain('term · veracity');
  expect(html).toContain('locked · edit on Memory');
  for (const control of ['<input', '<select', '<button']) expect(html).not.toContain(control);
});
