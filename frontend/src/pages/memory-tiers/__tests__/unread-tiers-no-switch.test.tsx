// A save here writes the whole list of tiers. When the list could not be read there is nothing to switch, add or save: an empty list would be written.
import { mount } from '../../__tests__/trouble-kit';
import { expect, test } from 'bun:test';
import type { Tier, TiersClient, TiersPayload } from '../../../api/tiers';
import { TierEditor } from '../TierEditor';

const TIER = { key: 'learning', label: 'Made-up tier', color: '#C084FC', order: 1, enabled: true, search: 'normal', fade: 'none', shared: false, agents_only: false, from: [] } as unknown as Tier;
const LIST = { tiers: [TIER], views: { superseded: { enabled: true } }, humanMove: false } as unknown as TiersPayload;

test('the reason and a way to try again; the list and its switches when it was read', async () => {
  let fail = true;
  const saved: unknown[] = [];
  const client = {
    tiers: async () => { if (fail) throw new Error('made-up trouble'); return LIST; },
    counts: async () => ({ counts: {} }), saveTiers: async (...args: unknown[]) => { saved.push(args); },
  } as unknown as TiersClient;
  const page = await mount(<TierEditor client={client} />, '/settings/tiers');
  expect(page.text()).toContain('Could not load "Memory tiers"made-up trouble');
  expect(page.text().split('made-up trouble')).toHaveLength(2); // said once
  for (const control of ['+ Add tier', 'People can move notes between tiers']) expect(page.text()).not.toContain(control);
  fail = false;
  await page.press('Load it again');
  for (const control of ['Made-up tier', '+ Add tier', 'People can move notes between tiers']) expect(page.text()).toContain(control);
  expect([page.text().includes('made-up trouble'), saved]).toEqual([false, []]);
  await page.unmount();
});
