import { expect, test } from 'bun:test';
import { SYSTEM_SECTIONS } from '../AppSidebar/groups';

test('a section keyed system sits under the System heading', () => {
  expect(SYSTEM_SECTIONS.has('system')).toBe(true);
});
