// The Federation page (#3170 step 4) draws, per peer, the tiers shared with it and their note counts, then its last
// calls; paired peers first; a load error offers Try again; no peer at all says so.
import { expect, test } from 'bun:test';
import { render } from '../../content-types/__tests__/kit';
import { t as translate } from '@ui-oracle/shared-ui';
import type { FederationView } from '../../../api/federation';
import { FederationBody } from '../FederationPage';

const t = (key: string, params?: Record<string, string | number>) => translate(key, params);
const open = { key: 'open', label: 'Open', color: '#888', count: 1, to: 'all' as const };
const view: FederationView = {
  everyone: [open],
  peers: [
    { name: 'neo', paired: false, expiresAt: null, tiers: [open], notes: 1, calls: [] },
    { name: 'white', paired: true, expiresAt: null, notes: 3, tiers: [{ key: 'tier-a', label: 'Tier A', color: '#123', count: 2, to: 'named' }, open],
      calls: [{ at: 3000, tool: 'oracle_search', interface: ['arra.search/1'] }] },
  ],
};

test('per peer: shared tiers with counts and last calls, paired first; errors and emptiness are said', () => {
  const html = render(<FederationBody view={view} error="" onRetry={() => {}} t={t} />);
  expect(html.indexOf('data-peer="white"')).toBeLessThan(html.indexOf('data-peer="neo"'));
  const white = html.slice(html.indexOf('data-peer="white"'), html.indexOf('data-peer="neo"'));
  expect(white).toContain('paired, no expiry');
  expect(white).toContain('Tier A');
  expect(white).toContain('3 notes it can search');
  expect(white).toContain('oracle_search · arra.search/1');
  const neo = html.slice(html.indexOf('data-peer="neo"'));
  expect(neo).toContain('not paired now');
  expect(neo).not.toContain('Tier A');
  expect(neo).toContain('No calls yet.');
  expect(html).toContain('Shared with every paired oracle: Open');

  expect(render(<FederationBody view={{ peers: [], everyone: [] }} error="" onRetry={() => {}} t={t} />)).toContain('No paired oracle yet');
  const failed = render(<FederationBody view={null} error="boom" onRetry={() => {}} t={t} />);
  expect(failed).toContain('Could not read the federation view: boom');
  expect(failed).toContain('Try again');
});
