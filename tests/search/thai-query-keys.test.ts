// Thai query words reach entity keys: a Thai run has no spaces, and Thai vowels and tone marks are part of a key.
import { expect, test } from 'bun:test';
import { entityKey } from '../../src/search/entity-key.ts';
import { thaiQueryKeys } from '../../src/search/thai-query-keys.ts';

test('entityKey keeps Thai vowels and tone marks', () => {
  expect(entityKey('เชียงใหม่')).toBe('เชียงใหม่');
  expect(entityKey('ใหม่')).not.toBe(entityKey('ใหม'));
  expect(entityKey('Cloudflare Workers')).toBe('cloudflare-workers');
});

test('a Thai query yields the entity it names, from inside a run with no spaces', () => {
  const keys = thaiQueryKeys('ฝนตกหนักที่เชียงใหม่ กรมอุตุนิยมวิทยา');
  expect(keys).toContain('เชียงใหม่');
  expect(keys).toContain('กรมอุตุนิยมวิทยา');
  expect(keys.length).toBeLessThanOrEqual(48);
});

test('no Thai, no Thai keys', () => {
  expect(thaiQueryKeys('cloudflare workers')).toEqual([]);
});
