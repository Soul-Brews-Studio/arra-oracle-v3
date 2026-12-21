/** Each avatar shows its space's initials and says its name and note count on hover (title) and to a screen reader. */
import { expect, test } from 'bun:test';
import { drawRow } from './space-kit';

test('initials inside, "name · N notes" as title, Everything as a glyph with the total', () => {
  const html = drawRow();
  expect(html).toMatch(/title="Nonsense Matters · 1 note"[^>]*>NM<\/button>/);
  expect(html).toMatch(/title="arthur-visions · 271 notes"[^>]*>AV<\/button>/);
  expect(html).toMatch(/title="Everything · 2,835 notes"[^>]*><svg/);
  expect(html).toContain('aria-label="nat · 1,902 notes"');
  // 32 px round avatars
  expect(html).toContain('h-8 w-8');
  expect(html).toContain('rounded-full');
});
