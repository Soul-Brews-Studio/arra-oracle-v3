import { expect, test } from 'bun:test';
import { TypesTable } from '../ContentTypes';
import { render, type } from './kit';

test('a type that is switched off stays listed, dimmed, says Off and its switch is unchecked', () => {
  const html = render(<TypesTable locale="en" onToggle={() => {}} types={[type({ key: 'organisation', enabled: false }), type({ key: 'decision' })]} />);
  const row = (key: string) => html.split('<tr ').find((chunk) => chunk.includes(`data-type="${key}"`)) ?? '';
  expect(row('organisation')).toContain('data-off="true"');
  expect(row('organisation')).toContain('opacity-45');
  expect(row('organisation')).toContain('organisation · Off');
  expect(row('organisation')).not.toContain('checked');
  expect(row('decision')).not.toContain('data-off');
  expect(row('decision')).not.toContain('opacity-45');
  expect(row('decision')).toContain('checked');
});
