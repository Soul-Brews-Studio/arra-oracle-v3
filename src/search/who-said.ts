/**
 * The who-said-it filters (#3433): said_by, room, said_after, said_before. Parsed for `parseSearchFilters` and turned
 * into clauses over `oracle_documents` for `filterSql`, so they reach the keyword, vector and pointer legs like the rest.
 */
import { isDateOnly } from '../content-types/said-at.ts';

export interface WhoSaidFilters {
  /** Persons, compared without ASCII case; empty or absent = anyone. */
  saidBy?: string[];
  rooms?: string[];
  /** Epoch ms, both inclusive. A date bound covers its whole day (UTC). */
  saidAfter?: number;
  saidBefore?: number;
}

const DAY_MS = 86_400_000;

/** A date or an ISO datetime as epoch ms; a bare date is the start of the day, or its last ms with `endOfDay`. */
function bound(raw: unknown, endOfDay: boolean): number | undefined | null {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const text = String(raw).trim();
  if (!isDateOnly(text.slice(0, 10))) return null;
  const ms = Date.parse(text);
  if (!Number.isFinite(ms)) return null;
  return endOfDay && text.length === 10 ? ms + DAY_MS - 1 : ms;
}

export function parseWhoSaid(
  saidBy: string[], rooms: string[], raw: { said_after?: unknown; said_before?: unknown },
): { ok: true; filters: WhoSaidFilters } | { ok: false; error: string } {
  const saidAfter = bound(raw.said_after, false);
  const saidBefore = bound(raw.said_before, true);
  if (saidAfter === null) return { ok: false, error: `Invalid said_after: ${String(raw.said_after)}. Expected a date (2026-12-22) or an ISO datetime` };
  if (saidBefore === null) return { ok: false, error: `Invalid said_before: ${String(raw.said_before)}. Expected a date (2026-12-22) or an ISO datetime` };
  return {
    ok: true,
    filters: {
      ...(saidBy.length ? { saidBy: [...new Set(saidBy)] } : {}),
      ...(rooms.length ? { rooms: [...new Set(rooms)] } : {}),
      ...(saidAfter !== undefined ? { saidAfter } : {}),
      ...(saidBefore !== undefined ? { saidBefore } : {}),
    },
  };
}

export function hasWhoSaid(f: WhoSaidFilters): boolean {
  return !!(f.saidBy?.length || f.rooms?.length) || f.saidAfter !== undefined || f.saidBefore !== undefined;
}

/** `said_at` as epoch ms in SQL: a date-only value is stored as text (content-types/said-at.ts). */
const saidAtSql = (a: string, plusMs: number): string =>
  `CASE typeof(${a}.said_at) WHEN 'text' THEN CAST(strftime('%s', ${a}.said_at) AS INTEGER) * 1000 + ${plusMs} ELSE ${a}.said_at END`;

/** Clauses (to be ANDed) and their parameters. A note with no value for a filtered field does not match. */
export function whoSaidClauses(f: WhoSaidFilters, alias: string): { clauses: string[]; params: Array<string | number> } {
  const clauses: string[] = [];
  const params: Array<string | number> = [];
  const oneOf = (column: string, values?: string[]) => {
    if (!values?.length) return;
    clauses.push(`${alias}.${column} COLLATE NOCASE IN (${values.map(() => '?').join(',')})`);
    params.push(...values);
  };
  oneOf('said_by', f.saidBy);
  oneOf('room', f.rooms);
  // A date-only note covers its whole day: it matches when any of that day is inside the range.
  if (f.saidAfter !== undefined) { clauses.push(`${saidAtSql(alias, DAY_MS - 1)} >= ?`); params.push(f.saidAfter); }
  if (f.saidBefore !== undefined) { clauses.push(`${saidAtSql(alias, 0)} <= ?`); params.push(f.saidBefore); }
  return { clauses, params };
}

export function describeWhoSaid(f: WhoSaidFilters): Record<string, unknown> {
  return {
    ...(f.saidBy?.length ? { said_by: f.saidBy } : {}),
    ...(f.rooms?.length ? { room: f.rooms } : {}),
    ...(f.saidAfter !== undefined ? { said_after: new Date(f.saidAfter).toISOString() } : {}),
    ...(f.saidBefore !== undefined ? { said_before: new Date(f.saidBefore).toISOString() } : {}),
  };
}
