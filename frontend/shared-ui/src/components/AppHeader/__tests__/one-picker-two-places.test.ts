/** One Space picker for both places: the sidebar draws it wrapping, the header draws the same component. */
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (rel: string) => readFileSync(join(import.meta.dir, '..', rel), 'utf8');

test('the sidebar and the header both render SpaceSwitcher, which draws the avatar row', () => {
  expect(read('../AppSidebar/SidebarPanel.tsx')).toContain('<SpaceSwitcher wrap />');
  expect(read('AppHeader.tsx').match(/<SpaceSwitcher \/>/g)?.length).toBe(2);
  expect(read('SpaceSwitcher.tsx')).toContain('<SpaceAvatars ');
});
