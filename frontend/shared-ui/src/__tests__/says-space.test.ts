/** Which of the server's reads tell of the chosen space: its own ones that every visit begins with, whole paths only. */
import { expect, test } from 'bun:test';
import { space } from './refusal-env';

const says = (path: string) => space.SAYS_SPACE.test(path);

test('the reads every visit begins with, with and without the version', () => {
  const reads = ['health', 'settings', 'auth/status', 'menu/nav', 'menu/layout', 'stats', 'list', 'search'];
  expect(reads.filter((read) => !says(`/api/${read}`) || !says(`/api/v1/${read}/`))).toEqual([]);
});

test('no other path: not the lists of spaces, not a plugin that ends alike, not what stands below one', () => {
  expect(['/api/tenants', '/api/v1/arra/spaces', '/api/v1/made-up/list', '/api/settings/x', '/api/menu', '/files/api/list'].filter(says)).toEqual([]);
});
