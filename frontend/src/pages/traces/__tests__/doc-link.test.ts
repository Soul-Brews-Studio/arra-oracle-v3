/**
 * #3369: a found entry opens /doc/<id> when its id is known: its own id, the id the server resolved for its path
 * (oracle_trace stores paths like ψ/memory/learnings/x.md, never ids), or text that is itself an id. Else a Search.
 */
import { expect, test } from 'bun:test';
import { docHref, foundItem, looksLikeDocId, searchHref } from '../docLink';

const path = 'ψ/memory/learnings/2026-12-21_x.md';

test('looksLikeDocId: an id, not a path or a file name', () => {
  expect(looksLikeDocId('learning_2026-12-21_x')).toBe(true);
  expect(looksLikeDocId(path)).toBe(false);
  expect(looksLikeDocId('2026-12-21_x.md')).toBe(false);
  expect(looksLikeDocId('plain words')).toBe(false);
});

test('a stored path opens the id the server resolved for it', () => {
  expect(foundItem(path, 0, { [path]: 'learning_2026-12-21_x_0' }).docId).toBe('learning_2026-12-21_x_0');
  expect(foundItem({ path, type: 'learning' }, 1, { [path]: 'learning_2026-12-21_x_0' }).docId).toBe('learning_2026-12-21_x_0');
});

test('an unresolved path falls back to a Search for its name', () => {
  const it = foundItem(path, 0);
  expect(it.docId).toBeNull();
  expect(it.searchTerm).toBe('2026-12-21_x');
});

test('an entry id wins; a bare id opens itself', () => {
  expect(foundItem({ id: 'retro_a_1', path }, 0, { [path]: 'other' }).docId).toBe('retro_a_1');
  expect(foundItem('learning_2026-12-21_y', 0).docId).toBe('learning_2026-12-21_y');
});

test('hrefs encode the id and the term', () => {
  expect(docHref('a b')).toBe('/doc/a%20b');
  expect(searchHref('x&y')).toBe('/search?q=x%26y');
});
