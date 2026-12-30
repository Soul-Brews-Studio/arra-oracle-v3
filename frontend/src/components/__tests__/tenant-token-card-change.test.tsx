// The token card on a page: what it says of a token that cannot be sent, and that Clear takes the notes along that the token had opened.
import './studio-page';
import './mode-kit';
import { mount } from './dom-kit';
import { expect, spyOn, test } from 'bun:test';
import { getTenantToken, idbStore, localStore, setTenantToken } from '@ui-oracle/shared-ui';
import { TenantTokenCard } from '../TenantTokenCard';

test('a sign nobody sees: nothing is saved, and the card says why; the right one is saved and the line is gone', async () => {
  let changes = 0;
  const card = await mount(<TenantTokenCard onChange={() => { changes += 1; }} />);
  await card.send('made-up-token\u200b');
  expect([getTenantToken(), changes]).toEqual(['', 0]);
  expect(card.text()).toContain('This token cannot be sent');
  await card.send('made-up-token');
  expect([getTenantToken(), changes, card.value()]).toEqual(['made-up-token', 1, '']); // and it does not stay in the field
  expect(card.text()).toContain('A token is set in this browser.');
  expect(card.text()).not.toContain('This token cannot be sent');
  await card.send('made-up-token\u200b');
  expect(card.text()).toContain('This token cannot be sent');
  await card.press('Clear'); // the line was about a paste, and nothing is left to say it of
  expect(card.text()).not.toContain('This token cannot be sent');
  await card.unmount();
});

/** The tests' stand-in for the browser's storage cannot list its names; Clear needs that. */
function listedStorage() {
  const kept = new Map<string, string>();
  const storage = {
    get length() { return kept.size; }, key: (i: number) => [...kept.keys()][i] ?? null,
    getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); },
  };
  (globalThis as Record<string, unknown>).localStorage = storage;
}

test('Clear: the token and every kept answer', async () => {
  let changes = 0;
  listedStorage();
  setTenantToken('made-up-token');
  await localStore.set('made-up::doc', { v: '1', ts: 1, ttl: 1, data: 'a made-up private line' });
  expect(await localStore.get('made-up::doc')).not.toBeNull();
  const big = spyOn(idbStore, 'clear'); // where the long notes are kept
  const card = await mount(<TenantTokenCard onChange={() => { changes += 1; }} />);
  await card.press('Clear');
  expect([getTenantToken(), await localStore.get('made-up::doc'), changes]).toEqual(['', null, 1]);
  expect(big).toHaveBeenCalledTimes(1);
  expect(card.text()).toContain('No token is set.');
  await card.unmount();
});
