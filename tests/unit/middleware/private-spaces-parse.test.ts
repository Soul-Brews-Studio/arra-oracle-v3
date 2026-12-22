/** ORACLE_PRIVATE_SPACES parsing: a trimmed comma list; 'default' and '*' are ignored with one warning each (#3374). */
import { expect, spyOn, test } from 'bun:test';
import { isPrivateSpace, notPrivateSql, privateSpaces } from '@/middleware/private-spaces.ts';

test('parses a comma list and ignores blanks', () => {
  expect([...privateSpaces(' relic , vault ,,')].sort()).toEqual(['relic', 'vault']);
  expect(privateSpaces('').size).toBe(0);
  expect(isPrivateSpace('relic', 'relic')).toBe(true);
  expect(isPrivateSpace('cedar', 'relic')).toBe(false);
  expect(isPrivateSpace(undefined, 'relic')).toBe(false);
});

test("'default' and '*' can never be private, and warn once", () => {
  const warn = spyOn(console, 'warn').mockImplementation(() => {});
  try {
    expect([...privateSpaces('default,*,relic')]).toEqual(['relic']);
    privateSpaces('default,*');
    expect(warn).toHaveBeenCalledTimes(2);
    expect(isPrivateSpace('default', 'default')).toBe(false);
  } finally { warn.mockRestore(); }
});

test('notPrivateSql builds the exclusion, or nothing', () => {
  expect(notPrivateSql('d', '')).toEqual({ clause: '', params: [] });
  expect(notPrivateSql('d', 'relic,vault')).toEqual({ clause: 'AND lower(d.tenant_id) NOT IN (?,?)', params: ['relic', 'vault'] });
});
