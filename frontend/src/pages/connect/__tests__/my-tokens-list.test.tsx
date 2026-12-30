// Your tokens: created, last used (GMT+7, labelled), and a revoke for each live one; a revoked one is dimmed and its button is off.
import { expect, test } from 'bun:test';
import { gmt7 } from '../connect-model';
import { drawConnect, me } from './kit';

const T0 = Date.UTC(2026, 11, 21, 3, 5);

test('times are GMT+7 and labelled', () => {
  expect(gmt7(T0)).toBe('2026-12-21 10:05 GMT+7');
  expect(gmt7(null)).toBe('—');
});

test('a live token and a revoked one', () => {
  const tokens = [
    { id: 'mt_live', created_at: T0, last_used_at: T0 + 3_600_000, scope: 'read' as const, revoked: false },
    { id: 'mt_old', created_at: T0 - 86_400_000, last_used_at: null, scope: 'write' as const, revoked: true },
  ];
  const markup = drawConnect({ me: me({ tokens }) });
  expect(markup).toContain('2026-12-21 10:05 GMT+7');
  expect(markup).toContain('2026-12-21 11:05 GMT+7');
  expect(markup).toContain('never');
  expect(markup).toMatch(/data-revoke-own="mt_live"(?![^>]*disabled)/);
  expect(markup).toMatch(/data-revoke-own="mt_old"[^>]*disabled/);
});

test('nobody identified: no token list', () => {
  expect(drawConnect({ me: me({ identity: null }) })).not.toContain('data-my-tokens');
});
