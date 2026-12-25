// The notice for each kind of refusal: what it says, whether it offers a way back, and whether a token could help.
import { expect, test } from 'bun:test';
import { setLocale } from '@ui-oracle/shared-ui';
import { draw } from './mode-kit';
import { RefusedLanding } from '../RefusedLanding';
import en from '../../locales/en.json';
import th from '../../locales/th.json';

const notice = (space: string, reason: 'no-token' | 'wrong-token' | 'closed', words = '') => draw(<RefusedLanding refusal={{ space, reason, words, late: false }} />);
const has = (markup: string) => ({ back: markup.includes('Open the default space'), token: markup.includes('type="password"'), open: /<details[^>]*\sopen=""/.test(markup) });

test('a space with a token: the name, the reason, the way back, and the token field folded away', () => {
  const none = notice('cedar', 'no-token'), wrong = notice('cedar', 'wrong-token');
  expect(none).toContain('&quot;cedar&quot; asks for a token');
  expect(none).toContain('this browser has none');
  expect(wrong).toContain('did not take the token that is saved in this browser');
  expect(none).toMatch(/<h1[^>]*tabindex="-1"[^>]*aria-describedby="refused-why"/); // takes the keyboard, and the reason is read with it
  expect([has(none), has(wrong)]).toEqual([{ back: true, token: true, open: false }, { back: true, token: true, open: false }]);
});

test('a space no token opens: the server\'s own words and the way back only', () => {
  const closed = notice('cedar', 'closed', 'private space "cedar" has no token configured (ORACLE_TENANT_TOKENS)');
  expect(closed).toContain('&quot;cedar&quot; cannot be opened');
  expect(closed).toContain('has no token configured (ORACLE_TENANT_TOKENS)');
  expect(has(closed)).toEqual({ back: true, token: false, open: false });
  const server = notice('', 'closed', 'invalid tenant token config'); // the default space, on a server whose token list is broken
  expect(server).toContain('This server cannot be opened');
  expect(has(server)).toEqual({ back: false, token: false, open: false });
});

test('the default space asks for a token itself: no way back to it, and the token field open', () => {
  const own = notice('', 'no-token');
  expect(own).toContain('This server asks for a token');
  expect(has(own)).toEqual({ back: false, token: true, open: true });
});

test('in Thai too', () => {
  setLocale('th');
  try { expect(notice('cedar', 'no-token')).toContain('ขอโทเคน'); } finally { setLocale('en'); }
  const ours = Object.keys(en).filter((key) => /^gate\.(refused|failing|busy)|^state\.(loadAgain|pageFailed)|^settings\.tenantToken\./.test(key));
  expect(ours.length).toBeGreaterThan(20);
  expect(ours.filter((key) => !(th as Record<string, string>)[key])).toEqual([]);
});
