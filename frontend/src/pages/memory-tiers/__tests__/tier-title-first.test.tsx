// A tier page puts its title block first and the tier tabs under it, like every other page (grid review 2026-12-21:
// the h1 sat 110 px lower, under TierTabs and TierShareBar).
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import type { Tier, TiersClient } from '../../../api/tiers';
import { TierView } from '../TierView';

const tier: Tier = { key: 'learning', label: 'Learning', color: '#C084FC', order: 1, enabled: true, search: 'normal', fade: 'normal', from: [] };
const client = { docs: () => new Promise(() => {}) } as unknown as TiersClient;

test('the h1 renders before the tier tabs', () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <TierView client={client} tiers={[tier]} counts={null} view="learning" humanMove={false} tabs={<div data-tier-tabs-marker />} />
    </MemoryRouter>,
  );
  const h1 = html.indexOf('<h1');
  const tabs = html.indexOf('data-tier-tabs-marker');
  expect(h1).toBeGreaterThan(-1);
  expect(tabs).toBeGreaterThan(h1);
});
