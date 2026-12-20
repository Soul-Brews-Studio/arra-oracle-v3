/**
 * Minute grouping for the Audit page (Nat 2026-12-20: "group in a minute ... show ss inside"). Pure: the page
 * only renders what groupByMinute returns. Local time, and the key carries the date so two days never merge.
 */
import type { AuditItem } from './auditView';

export type MinuteSummary = { op: string; table: string; count: number; rows: number };
export type MinuteGroup = {
  key: string; label: string; at: number; count: number;
  who: Record<string, number>; summary: MinuteSummary[]; items: AuditItem[];
};

const two = (n: number) => String(n).padStart(2, '0');
const atOf = (it: AuditItem) => (it.kind === 'fold' ? it.at : it.entry.at);

/** ":05" for the seconds of a timestamp (the hour and minute live in the minute header). */
export const secondsOf = (ms: number) => `:${two(new Date(ms).getSeconds())}`;

/** Minute groups, newest first; summary is every op+table written in the minute, most written first. */
export function groupByMinute(items: AuditItem[]): MinuteGroup[] {
  const groups = new Map<string, MinuteGroup>();
  const sums = new Map<string, Map<string, MinuteSummary>>();
  for (const it of items) {
    const at = atOf(it), d = new Date(at);
    const key = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
    let g = groups.get(key);
    if (!g) {
      g = { key, label: key.slice(11), at, count: 0, who: {}, summary: [], items: [] };
      groups.set(key, g); sums.set(key, new Map());
    }
    g.items.push(it);
    if (at > g.at) g.at = at;
    if (it.kind === 'fold') { g.count += it.count; continue; }
    g.count++;
    g.who[it.entry.who] = (g.who[it.entry.who] ?? 0) + 1;
    const sum = sums.get(key)!;
    for (const w of it.entry.writes) {
      const k = `${w.op} ${w.table}`, s = sum.get(k) ?? { op: w.op, table: w.table, count: 0, rows: 0 };
      s.count++; s.rows += w.rows; sum.set(k, s);
    }
  }
  for (const [key, g] of groups) g.summary = [...sums.get(key)!.values()].sort((a, b) => b.count - a.count || b.rows - a.rows);
  return [...groups.values()].sort((a, b) => b.at - a.at);
}

/** The top n summary items and how many more there are. */
export const topSummary = (summary: MinuteSummary[], n = 3) => ({ shown: summary.slice(0, n), more: Math.max(0, summary.length - n) });
