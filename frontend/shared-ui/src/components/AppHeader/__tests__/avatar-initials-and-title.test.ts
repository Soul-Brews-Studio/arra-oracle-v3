/** Each avatar shows its space's initials and says its name and note count on hover (title) and to a screen reader. */
import { expect, test } from 'bun:test';
import { drawRow } from './space-kit';

test('initials inside, "name · N notes" as title, Everything as a glyph with the total', () => {
  const html = drawRow();
  expect(html).toMatch(/title="Acme Works · 1 note"[^>]*>AW<\/button>/);
  expect(html).toMatch(/title="blue-river · 300 notes"[^>]*>BR<\/button>/);
  expect(html).toMatch(/title="Everything · 2,003 notes"[^>]*><svg/);
  expect(html).toContain('aria-label="org-a · 1,200 notes"');
  // 32 px round avatars
  expect(html).toContain('h-8 w-8');
  expect(html).toContain('rounded-full');
});
