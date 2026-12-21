/** HTTP for relic-to-traces: relic5 reads, arra trace reads/writes. */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { RelicTurn } from './about.ts';
import { PROJECT, type RelicSession, type SessionTrace } from './map.ts';

async function getJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(90_000) });
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json() as Promise<T>;
}

export function relicClient(base: string) {
  return {
    /** relic5 clamps limit to 500 (mcp.py relic_sessions); fail loudly rather than drop sessions past it. */
    async sessions(repo: string): Promise<RelicSession[]> {
      const page = await getJson<{ sessions: RelicSession[]; total?: number }>(`${base}/api/sessions?repo=${encodeURIComponent(repo)}&limit=500`);
      if (typeof page.total === 'number' && page.total > page.sessions.length) {
        throw new Error(`relic5 has ${page.total} sessions for "${repo}" but returned ${page.sessions.length}; page by since/until`);
      }
      return page.sessions;
    },
    /** Real subagents only: workflow-agent runs are relic5 children too, but not agents of this session's work. */
    subagents: async (id: string): Promise<number> =>
      ((await getJson<{ subagents?: { tier?: string }[] }>(`${base}/api/session?id=${id}`)).subagents ?? [])
        .filter((s) => s.tier === 'subagent').length,
    watermark: async (): Promise<string | null> =>
      (await getJson<{ watermarks?: { index?: { at?: string | null } } }>(`${base}/api/status`)).watermarks?.index?.at ?? null,
    turns: async (id: string): Promise<RelicTurn[]> =>
      (await getJson<{ turns: RelicTurn[] }>(`${base}/api/conversation?id=${id}&limit=40`)).turns,
    filesEdited: async (id: string): Promise<Record<string, number>> =>
      (await getJson<{ files_edited?: Record<string, number> }>(`${base}/api/recap?id=${id}`)).files_edited ?? {},
  };
}

/** Small copy of src/config/data-dir.ts resolveDataDir: tools/ stand alone (#3353). */
export function arraToken(): string {
  if (process.env.ARRA_TOKEN) return process.env.ARRA_TOKEN;
  return readFileSync(join(process.env.ORACLE_DATA_DIR?.trim() || join(homedir(), '.arra-oracle-v2'), 'mcp-http-token'), 'utf8').trim();
}

export function arraClient(base: string, token: string) {
  const auth = { Authorization: `Bearer ${token}` };
  return {
    /** sessionIds already traced for this project (the list omits sessionId, so each trace is read once). */
    async tracedSessionIds(): Promise<Set<string>> {
      const ids: string[] = [];
      // The server clamps offset to 10,000 (routes/traces/model.ts) and keeps hasMore true past it: stop on our own.
      for (let offset = 0; offset <= 10_000; offset += 100) {
        const page = await getJson<{ traces: { traceId: string }[]; hasMore: boolean; total: number }>(
          `${base}/api/v1/traces?project=${encodeURIComponent(PROJECT)}&limit=100&offset=${offset}`, auth);
        ids.push(...page.traces.map((t) => t.traceId));
        if (!page.hasMore || page.traces.length === 0 || ids.length >= page.total) break;
        if (offset === 10_000) throw new Error(`more than 10,100 traces for ${PROJECT}: idempotency check cannot see them all`);
      }
      const seen = new Set<string>();
      for (const id of ids) {
        const trace = await getJson<{ sessionId?: string | null }>(`${base}/api/v1/traces/${id}`, auth);
        if (trace.sessionId) seen.add(trace.sessionId);
      }
      return seen;
    },
    async create(trace: SessionTrace): Promise<string> {
      const res = await fetch(`${base}/api/v1/traces`, {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify(trace),
        signal: AbortSignal.timeout(30_000),
      });
      const body = await res.json().catch(() => ({})) as { trace_id?: string; error?: string };
      if (res.status !== 201 || !body.trace_id) throw new Error(`POST traces -> ${res.status} ${body.error ?? ''}`);
      return body.trace_id;
    },
  };
}

/** Run `fn` over items with at most `n` in flight; results keep input order. */
export async function pool<T, R>(items: T[], n: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }));
  return out;
}
