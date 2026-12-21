#!/usr/bin/env bun
/**
 * relic5 -> arra traces, for OUR sessions only (Soul-Brews-Studio/arra-oracle-v3 checkouts, worktrees, agents).
 *
 *   bun tools/relic-to-traces/run.ts            # dry run: counts + sample traces, writes nothing
 *   bun tools/relic-to-traces/run.ts --apply --legacy-write   # RETIRED (#3374): the relic plugin owns session traces (host.traces)
 *   bun tools/relic-to-traces/run.ts --lead     # also the m5 lead session (437c23d0) from transcript + git log
 *
 * Env: RELIC_URL (default http://127.0.0.1:8795), ARRA_URL (default http://127.0.0.1:47778),
 *      ARRA_TOKEN (default ~/.arra-oracle-v2/mcp-http-token). No tenant header: traces land in `default`.
 * Safe to re-run after relic5 indexes newer sessions: only new sessionIds are written.
 */
import { homedir } from 'node:os';
import { join } from 'node:path';
import { sessionAbout } from './about.ts';
import { arraClient, arraToken, pool, relicClient } from './clients.ts';
import { LEAD_SESSION, git, leadTrace } from './lead.ts';
import { REPO_MARK, editedFiles, isOurs, sessionToTrace, type SessionTrace } from './map.ts';

const args = new Set(process.argv.slice(2));
const apply = args.has('--apply');
if (apply && !args.has('--legacy-write')) {
  console.error('retired by #3374: the relic plugin owns session traces (host.traces); a run now would re-create adopted sessions with first-ask text in default');
  process.exit(1); // before any read of relic5 or write to arra
}
const relic = relicClient(process.env.RELIC_URL ?? 'http://127.0.0.1:8795');
const arra = arraClient(process.env.ARRA_URL ?? 'http://127.0.0.1:47778', arraToken());

const all = await relic.sessions(REPO_MARK);
const matched = all.filter(isOurs);
const ours = matched.filter((s) => (s.events ?? 0) > 0 && s.startedAt);
const newest = ours.map((s) => s.endedAt ?? '').sort().at(-1);
console.log(`relic5 (index ${await relic.watermark()}): ${all.length} sessions mention "${REPO_MARK}", ` +
  `${all.length - matched.length} are another repo's, ${matched.length - ours.length} empty; ${ours.length} ours, newest ends ${newest}`);

const count = { user: 0, agent: 0, title: 0, outside: 0 };
const relicFailed: string[] = [];
const built = await pool(ours, 6, async (s) => {
  try {
    const [turns, edited, subagents] = await Promise.all([relic.turns(s.uuid), relic.filesEdited(s.uuid), relic.subagents(s.uuid)]);
    const about = sessionAbout(turns);
    count[about ? about.from : 'title']++;
    const { files, outside } = editedFiles(edited);
    count.outside += outside;
    return sessionToTrace(s, about?.text ?? null, files, subagents);
  } catch (e) {
    relicFailed.push(`${s.uuid.slice(0, 8)}: ${e instanceof Error ? e.message : e}`);
    return null;
  }
});
let traces: SessionTrace[] = built.filter((t): t is SessionTrace => t !== null);
if (args.has('--lead')) {
  // relic5 holds the lead session only to 11 Dec; the lead trace (transcript + tonight's PRs) replaces its relic5 one.
  const relicLead = traces.find((t) => t.sessionId === LEAD_SESSION);
  traces = traces.filter((t) => t.sessionId !== LEAD_SESSION);
  git(['fetch', '--quiet', 'origin', 'delta']);
  traces.push(leadTrace({
    transcript: join(homedir(), '.arra-dev', 'sessions', '437c23d0-lead-session.txt'),
    since: '2026-12-21T00:00:00+07:00',
    ref: 'origin/delta',
    agents: relicLead?.agentCount ?? 1,
  }));
}
traces.sort((a, b) => a.createdAt - b.createdAt);

const traced = await arra.tracedSessionIds();
const todo = traces.filter((t) => !traced.has(t.sessionId));
console.log(`built ${traces.length} traces: about from a user ask ${count.user}, from the agent's line ${count.agent}, ` +
  `from the title ${count.title}; ${count.outside} edited paths outside the repo dropped; relic5 read failures ` +
  `${relicFailed.length}; already traced ${traces.length - todo.length}; to write ${todo.length}`);
for (const f of relicFailed) console.log(`  relic5 failed ${f}`);

if (!apply) {
  const lead = todo.find((t) => t.sessionId === LEAD_SESSION);
  const samples = [...todo.filter((t) => t !== lead).slice(-3), ...(lead ? [lead] : [])];
  for (const t of samples) console.log(JSON.stringify({ ...t, foundFiles: t.foundFiles.slice(0, 3), files: t.foundFiles.length,
    ...('foundCommits' in t ? { foundCommits: (t.foundCommits as unknown[]).length } : {}) }, null, 1));
  console.log('dry run: nothing written. Re-run with --apply.');
  process.exit(relicFailed.length ? 1 : 0);
}

let ok = 0;
const failed: string[] = [];
for (const t of todo) {
  try { await arra.create(t); ok++; } catch (e) { failed.push(`${t.sessionId.slice(0, 8)}: ${e instanceof Error ? e.message : e}`); }
}
console.log(`written ${ok}, failed ${failed.length}, skipped ${traces.length - todo.length}`);
for (const f of failed) console.log(`  failed ${f}`);
process.exit(failed.length || relicFailed.length ? 1 : 0);
