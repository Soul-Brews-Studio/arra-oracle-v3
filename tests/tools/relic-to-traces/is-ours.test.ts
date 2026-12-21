import { expect, test } from 'bun:test';
import { isOurs } from '@tools/relic-to-traces/map.ts';

test('ours = Soul-Brews-Studio/arra-oracle-v3 checkouts, not another repo that names a worktree arra-oracle-v3', () => {
  expect(isOurs({ repo: '-opt-Code-github-com-Soul-Brews-Studio-arra-oracle-v3-wt-sb-zebra-arra-9dec' })).toBe(true);
  expect(isOurs({ repo: '-opt-Code-github-com-soul-brews-studio-arra-oracle-v3-oracle' })).toBe(true);
  expect(isOurs({ repo: '-home-nat-Code-github-com-laris-co-neo-oracle-wt-4-arra-oracle-v3' })).toBe(false);
  expect(isOurs({ repo: '-opt-Code-github-com-Soul-Brews-Studio-arra-oracle-skills-cli' })).toBe(false);
});
