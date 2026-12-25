// What a screen reader is told without being asked: the line above the pages and a read that failed. The kit with effects (dom-kit) keeps no attributes, so this draws them.
import { expect, test } from 'bun:test';
import { draw } from './mode-kit';
import { BusyBanner } from '../BusyBanner';
import { Failed } from '../Failed';
import { RefusedBanner } from '../RefusedBanner';

test('refused, busy and failed say so in the role that fits', () => {
  const refused = draw(<RefusedBanner refusal={{ space: 'cedar', reason: 'no-token', words: '', late: true }} />);
  expect(refused).toMatch(/^<div role="alert" data-space-refused-late="no-token"/);
  expect(refused).toContain('</strong> · This page stays as it is.');
  expect(draw(<BusyBanner status={503} onRetry={() => {}} />)).toMatch(/^<div role="status" data-backend-busy="503"/);
  expect(draw(<Failed title="made-up" error="made-up trouble" onRetry={() => {}} />)).toContain('role="alert"');
});
