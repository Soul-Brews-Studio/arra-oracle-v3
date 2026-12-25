import { expect, test } from 'bun:test';
import { buildRegistry } from '@/content-types/resolve.ts';
import { validateTypeShape } from '@/content-types/validate.ts';

const feedOf = (key: string, files: Array<{ file: string; raw: unknown }> = []) => buildRegistry(files).byKey.get(key)!.feed;

test('built-ins: principle, learning, retro are tabs in order and in All; the rest are in All with no tab', () => {
  expect(feedOf('principle')).toMatchObject({ tab: true, all: true, order: 10 });
  expect(feedOf('learning')).toMatchObject({ tab: true, all: true, order: 20 });
  expect(feedOf('retro')).toMatchObject({ tab: true, all: true, order: 30 });
  expect(feedOf('decision')).toMatchObject({ tab: false, all: true });
});

test('an owner type chooses its own feed placement; a built-in override keeps what it does not set', () => {
  const book = { file: '/d/content-types/book.json', raw: { key: 'book', extends: 'memory', feed: { all: false, tab: true, order: 5, label: { en: 'Books', th: 'หนังสือ' } } } };
  expect(feedOf('book', [book])).toEqual({ tab: true, all: false, order: 5, label: { en: 'Books', th: 'หนังสือ' } });
  const retro = { file: '/d/content-types/retro.json', raw: { key: 'retro', feed: { order: 1 } } };
  expect(feedOf('retro', [retro])).toMatchObject({ tab: true, all: true, order: 1 });
});

test('a bad feed shape is refused with a message', () => {
  const { def, errors } = validateTypeShape({ key: 'x', feed: { all: 'no', order: 'first' } });
  expect(def).toBeNull();
  expect(errors).toEqual(['feed.all: must be true or false', 'feed.order: must be a number']);
});
