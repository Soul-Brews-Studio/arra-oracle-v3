import { describe, expect, test } from 'bun:test';
import { FLEET_SEARCH_CONTRACT, mockFleetMessages, mockFleetThread, searchMockFleetMessages } from '../../fleetLogMock';
import {
  actor,
  dayEnd,
  dayStart,
  emptyFleetFilters,
  endpointLabel,
  fleetSearchParams,
  fleetSummary,
  pickActiveThread,
  preview,
  threadEndpoint,
  toggleChannel,
} from '../fleetLogModel';

describe('fleet search params', () => {
  test('only uses parameter names the declared contract carries (plus paging)', () => {
    const declared = FLEET_SEARCH_CONTRACT.split('?')[1]!.split('&').map((pair) => pair.split('=')[0]);
    const params = fleetSearchParams({ query: 'x', channels: ['maw', 'git'], from: 'a', to: 'b', since: '2026-07-10', until: '2026-07-11' });
    for (const key of params.keys()) if (key !== 'limit') expect(declared).toContain(key);
    expect(params.get('channel')).toBe('maw,git');
  });

  test('sends since/until as local-day epoch bounds, not bare dates', () => {
    const params = fleetSearchParams({ ...emptyFleetFilters, since: '2026-07-10', until: '2026-07-10' });
    expect(Number(params.get('since'))).toBe(dayStart('2026-07-10'));
    expect(Number(params.get('until'))).toBe(dayEnd('2026-07-10'));
    expect(dayEnd('2026-07-10') - dayStart('2026-07-10')).toBe(86_399_999);
  });

  test('empty filters produce the bare endpoint', () => {
    expect(endpointLabel(emptyFleetFilters)).toBe('/api/fleet-log/search');
    expect(threadEndpoint('a|b c')).toBe('/api/fleet-log/thread/a%7Cb%20c');
  });
});

describe('fleet view-model', () => {
  test('preview compacts whitespace and truncates at 150 chars', () => {
    expect(preview('  a \n b ')).toBe('a b');
    expect(preview(null)).toBe('No text captured.');
    expect(preview('x'.repeat(200))).toHaveLength(150);
    expect(actor('  ')).toBe('unknown');
  });

  test('toggleChannel adds then removes', () => {
    const on = toggleChannel(emptyFleetFilters, 'vault');
    expect(on.channels).toEqual(['vault']);
    expect(toggleChannel(on, 'vault').channels).toEqual([]);
  });

  test('pickActiveThread keeps a visible selection and falls back to the newest thread', () => {
    const rows = searchMockFleetMessages(emptyFleetFilters);
    expect(pickActiveThread(rows, rows[3]!.threadKey!)).toBe(rows[3]!.threadKey!);
    expect(pickActiveThread(rows, 'gone')).toBe(rows[0]!.threadKey!);
    expect(pickActiveThread([], 'gone')).toBe('');
  });

  test('summary counts distinct threads and channels', () => {
    expect(fleetSummary(mockFleetMessages)).toEqual({ threads: 6, channels: 6 });
  });
});

describe('fixture search (retired mock behaviour)', () => {
  test('filters by channel and sorts newest first', () => {
    const rows = searchMockFleetMessages({ ...emptyFleetFilters, channels: ['maw'] });
    expect(rows.map((row) => row.id)).toEqual(['fl_mock_008', 'fl_mock_003']);
  });

  test('thread reads oldest first', () => {
    const rows = mockFleetThread('maw:claude48|m5:arra-oracle-v3:2026-07-11T05:30Z');
    expect(rows.map((row) => row.id)).toEqual(['fl_mock_003', 'fl_mock_008']);
  });
});
