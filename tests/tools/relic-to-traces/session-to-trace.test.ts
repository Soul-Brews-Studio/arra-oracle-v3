import { expect, test } from 'bun:test';
import { PROJECT, sessionToTrace } from '@tools/relic-to-traces/map.ts';

test('one relic5 session becomes one raw session trace that starts when the session started', () => {
  const session = { uuid: '65dfb347-0000-4000-8000-000000000000', name: null, repo: '-opt-Code-github-com-Soul-Brews-Studio-arra-oracle-v3',
    startedAt: '2026-12-09T11:00:00.000Z', endedAt: '2026-12-09T11:30:00.000Z' };
  const files = [{ path: 'src/a.ts', type: 'other' as const, matchReason: 'edited 2x in session' }];
  const trace = sessionToTrace(session, 'LogCard follows the light theme', files, 4);
  expect(trace).toEqual({ query: 'LogCard follows the light theme', queryType: 'session', scope: 'project', project: PROJECT,
    sessionId: session.uuid, foundFiles: files, durationMs: 30 * 60_000, agentCount: 5, status: 'raw',
    createdAt: Date.parse(session.startedAt) });
  expect(sessionToTrace(session, null, [], 0).query).toBe('session 65dfb347');
});
