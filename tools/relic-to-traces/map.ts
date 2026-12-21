/**
 * relic5 session -> arra trace input. Pure: no network, so it is the part under test.
 * One trace per session (handoff 2026-12-22, task "ingest ours").
 */

export const PROJECT = 'github.com/soul-brews-studio/arra-oracle-v3';
export const REPO_MARK = 'arra-oracle-v3';
const OUR_KEY = 'soul-brews-studio-arra-oracle-v3';
const QUERY_MAX = 160;

export interface RelicSession {
  uuid: string;
  name?: string | null;
  repo: string;
  home?: string;
  startedAt: string | null;
  endedAt?: string | null;
  events?: number;
  children?: number;
}

export interface FoundFile { path: string; type: 'other'; matchReason: string }

export interface SessionTrace {
  query: string;
  queryType: 'session';
  scope: 'project';
  project: string;
  sessionId: string;
  foundFiles: FoundFile[];
  /** Wall-clock span, first event to last: a session resumed over weeks spans weeks. */
  durationMs: number | null;
  agentCount: number;
  status: 'raw';
  /** Session start. The server keeps it when it is in the past (src/trace/store.ts createdAtFor). */
  createdAt: number;
}

/**
 * OUR repo only: the Soul-Brews-Studio/arra-oracle-v3 checkout, its worktrees and agent checkouts (relic5 keys such as
 * `-opt-Code-github-com-Soul-Brews-Studio-arra-oracle-v3-wt-x`). Not another repo's worktree that happens to be named
 * `arra-oracle-v3` (e.g. `-home-nat-Code-github-com-laris-co-neo-oracle-wt-4-arra-oracle-v3`).
 */
export function isOurs(session: Pick<RelicSession, 'repo'>): boolean {
  return session.repo.toLowerCase().includes(OUR_KEY);
}

/**
 * Any machine's checkout -> one name: `/opt/Code/github.com/Soul-Brews-Studio/arra-oracle-v3/agents/x/src/a.ts` and
 * `/home/oss/ghq/github.com/soul-brews-studio/arra-oracle-v3/src/a.ts` -> `src/a.ts`. A sibling repo keeps its name
 * (`arra-oracle-v3-oracle/ψ/…`). Outside a checkout (tmp, ~/.claude, another repo's ψ copy) -> null.
 */
export function repoRelative(path: string): string | null {
  const m = path.match(/\/github\.com\/soul-brews-studio\/(arra-oracle-v3[\w.-]*)\/(?:(?:agents|wt|\.claude\/worktrees)\/[^/]+\/)?(.+)$/i);
  if (!m) return null;
  const repo = m[1].toLowerCase();
  return repo === REPO_MARK ? m[2] : `${repo}/${m[2]}`;
}

/**
 * Edited files, repo-relative. relic5 can hold one session's tool rows under two roots (`/home/nat/…` and `/opt/…`
 * copies), which list each edit twice; the larger count per relative path wins instead of the sum.
 */
export function editedFiles(filesEdited: Record<string, number>): { files: FoundFile[]; outside: number } {
  const best = new Map<string, number>();
  let outside = 0;
  for (const [path, edits] of Object.entries(filesEdited)) {
    const rel = repoRelative(path);
    if (!rel) { outside++; continue; }
    best.set(rel, Math.max(best.get(rel) ?? 0, edits));
  }
  const files = [...best.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([path, edits]) => ({ path, type: 'other' as const, matchReason: `edited ${edits}x in session` }));
  return { files, outside };
}

export function shorten(text: string, max = QUERY_MAX): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

export function sessionToTrace(session: RelicSession, about: string | null, files: FoundFile[], subagents: number): SessionTrace {
  const start = Date.parse(session.startedAt ?? '');
  const end = session.endedAt ? Date.parse(session.endedAt) : NaN;
  const fallback = (session.name ?? '').trim() || `session ${session.uuid.slice(0, 8)}`;
  return {
    query: shorten(about ?? fallback),
    queryType: 'session',
    scope: 'project',
    project: PROJECT,
    sessionId: session.uuid,
    foundFiles: files,
    durationMs: Number.isFinite(end) && end >= start ? end - start : null,
    agentCount: subagents + 1,
    status: 'raw',
    createdAt: start,
  };
}
