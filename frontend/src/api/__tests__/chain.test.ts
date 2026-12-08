import { describe, expect, test } from 'bun:test';
import { chainDay, replacedCount, via, type ChainLink } from '../chain';

const link = (id: string, over: Partial<ChainLink> = {}): ChainLink => ({ id, title: id, source_file: `${id}.md`, ...over });

describe('supersede chain', () => {
  test('the arrow carries the day and the reason, whichever it has', () => {
    expect(via(link('a', { superseded_at: '2026-12-08T10:00:00Z', reason: 'merged into one note' }))).toBe('2026-12-08 · merged into one note');
    expect(via(link('a', { superseded_at: 1_796_688_000 }))).toBe('2026-12-08');
    expect(via(link('a', { reason: ' wrong date ' }))).toBe('wrong date');
    expect(via(link('a'))).toBe('');
  });
  test('days read seconds, milliseconds and ISO, and ignore junk', () => {
    expect(chainDay(1_796_688_000_000)).toBe('2026-12-08');
    expect(chainDay('not a date')).toBe('');
    expect(chainDay(null)).toBe('');
  });
  test('"replaced N×" counts the links before the current note; a lone note replaced nothing', () => {
    expect(replacedCount([link('a'), link('b'), link('c')])).toBe(2);
    expect(replacedCount([link('a')])).toBe(0);
    expect(replacedCount(undefined)).toBe(0);
  });
});
