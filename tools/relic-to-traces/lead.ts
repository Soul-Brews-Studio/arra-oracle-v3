/**
 * The m5 lead session (437c23d0) as one trace. relic5 here holds it only to 11 Dec, so its end comes from the
 * transcript the lead copied over, and its files from what tonight's PRs changed on `delta` (git log).
 */
import { existsSync, readFileSync } from 'node:fs';
import { PROJECT, type SessionTrace } from './map.ts';

export const LEAD_SESSION = '437c23d0-2598-4464-9add-5d69ded1432f';
export const LEAD_QUERY = 'arra-oracle-v3 lead: library plugin, spaces, vault scanner, traces';
const LEAD_START = '2026-08-20T11:15:54.540Z'; // relic5 startedAt

/** Transcript headers read `── 2026-12-22T00:41 m5 user …`. They are GMT+7 (the first one, 18:15, is relic5's 11:15Z). */
export function lastTranscriptTime(text: string): number | null {
  const stamps = [...text.matchAll(/^── (\d{4}-\d\d-\d\dT\d\d:\d\d) /gm)];
  const last = stamps.at(-1)?.[1];
  return last ? Date.parse(`${last}:00+07:00`) : null;
}

const REPO_ROOT = new URL('../..', import.meta.url).pathname;

export function git(args: string[]): string {
  const run = Bun.spawnSync(['git', ...args], { cwd: REPO_ROOT, stdout: 'pipe', stderr: 'pipe' });
  if (run.exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${run.stderr.toString()}`);
  return run.stdout.toString();
}

export function leadTrace(opts: { transcript: string; since: string; ref: string; agents: number }): SessionTrace & {
  foundCommits: { hash: string; shortHash: string; date: string; message: string; filesChanged: number }[];
} {
  // The PR work only: merge commits list no files, and `bump:` commits (one per deploy) only touch package.json.
  const log = git(['log', opts.ref, `--since=${opts.since}`, '--no-merges', '--invert-grep', '--grep=^bump:',
    '--format=@@%H%x09%h%x09%cI%x09%s', '--name-only']);
  const commits: { hash: string; shortHash: string; date: string; message: string; filesChanged: number }[] = [];
  const files = new Map<string, number>();
  for (const block of log.split('@@').filter(Boolean)) {
    const [head, ...paths] = block.trim().split('\n');
    const [hash, shortHash, date, message] = head.split('\t');
    const changed = paths.filter(Boolean);
    commits.push({ hash, shortHash, date, message, filesChanged: changed.length });
    for (const p of changed) files.set(p, (files.get(p) ?? 0) + 1);
  }
  const start = Date.parse(LEAD_START);
  const end = existsSync(opts.transcript) ? lastTranscriptTime(readFileSync(opts.transcript, 'utf8')) : null;
  return {
    query: LEAD_QUERY,
    queryType: 'session',
    scope: 'project',
    project: PROJECT,
    sessionId: LEAD_SESSION,
    foundFiles: [...files.entries()].sort((a, b) => b[1] - a[1])
      .map(([path, n]) => ({ path, type: 'other' as const, matchReason: `changed by ${n} commit(s) on ${opts.ref} since ${opts.since}` })),
    foundCommits: commits,
    durationMs: end && end > start ? end - start : null,
    agentCount: opts.agents,
    status: 'raw',
    createdAt: start,
  };
}
