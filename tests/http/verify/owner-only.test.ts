// /api/verify through the whole app: the owner only, a GET writes nothing, and check:false marks only live rows whose file is gone from a
// folder the run walked.
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import { join } from 'node:path';
import { setEnv } from '@tests/_support/env-undo.ts';
import { admin, appHere, code, master, OPEN_LOCAL, OTHERS, put, relic, rows, sow } from '@tests/_support/file-owner-kit.ts';

let ask: Awaited<ReturnType<typeof appHere>>, member = {};
beforeAll(async () => {
  put('ψ/memory/learnings/here.md', '# here\n');
  put('ψ/learn/a.md', '# a\n');
  put('ψ/inbox/loose.md', '# loose\n');
  put('ψ/inbox/theirs.md', '# theirs\n');
  put('elsewhere/kept.md', '# kept\n');
  fs.symlinkSync(join(code, 'elsewhere-not-mounted'), join(code, 'ψ/memory/learnings/linked'));
  ask = await appHere();
  sow((await import('@/db/index.ts')).sqlite, [
    { id: 'here', by: 'indexer', file: 'ψ/memory/learnings/here.md' }, { id: 'gone', by: 'indexer', file: 'ψ/memory/learnings/gone.md' }, { id: 'gone-dir', by: 'indexer', file: 'ψ/memory/learnings/2026/gone.md' },
    { id: 'replaced', by: 'indexer', file: 'ψ/memory/learnings/gone.md', supersededBy: 'here' }, { id: 'removed', by: 'indexer', file: 'ψ/memory/learnings/removed.md', supersededBy: '_vault_removed' },
    { id: 'imported', by: 'import-obsidian', file: 'imported/x.md' }, { id: 'mined', by: 'mine', file: 'mine/zz/x.md' }, { id: 'hub', by: 'ann', file: 'hub:zz/ψ/memory/learnings/x.md' },
    { id: 'inbox', by: 'indexer', file: 'ψ/inbox/gone.md' }, { id: 'linked', by: 'indexer', file: 'ψ/memory/learnings/linked/x.md' }, { id: 'no-dir', by: 'indexer', file: 'ψ/memory/resonance/x.md' },
    { id: 'no-repo', by: 'indexer', file: 'github.com/acme/not-here/ψ/memory/learnings/x.md' }, { id: 'theirs', space: 'relic', by: 'indexer', file: 'ψ/inbox/theirs.md' }, { id: 'relic-gone', space: 'relic', by: 'indexer', file: 'ψ/memory/learnings/relic-gone.md' },
  ]);
  const { mintMemberToken } = await import('@/connect/store.ts');
  member = { authorization: `Bearer ${mintMemberToken({ login: 'ann@acme.test', displayName: 'Ann', tenantId: 'acme', scope: 'write', createdBy: 'test' }).token}` };
}, 60_000);
const marks = () => rows<{ id: string; superseded_by: string }>('SELECT id, superseded_by FROM oracle_documents WHERE superseded_by IS NOT NULL ORDER BY id');
const START = [{ id: 'removed', superseded_by: '_vault_removed' }, { id: 'replaced', superseded_by: 'here' }];

test('anyone but the owner: no report and no mark', async () => {
  for (const [who, headers] of Object.entries({ ...OTHERS, 'a member token': member, 'a private space with its token': relic })) {
    for (const [method, path, body] of [['GET', 'verify'], ['GET', 'verify?check=false'], ['HEAD', 'verify?check=false'], ['POST', 'verify', {}], ['POST', 'verify', { check: false }], ['POST', 'verify', { check: 'x' }], ['POST', 'verify/', { check: false }]] as const) {
      const { status, text } = await ask(method, path, headers, body);
      expect([who, method, path, [400, 401, 403].includes(status), /only reports|\.md/.test(text)]).toEqual([who, method, path, true, false]);
    }
  }
  expect(marks()).toEqual(START);
});

test('a GET or a HEAD of the owner reports, and never writes', async () => {
  for (const headers of [master, admin]) {
    const report = JSON.parse((await ask('GET', 'verify', headers)).text);
    expect(report.orphaned.sort()).toEqual(['ψ/memory/learnings/2026/gone.md', 'ψ/memory/learnings/gone.md']);
    expect(report.untracked).toEqual(['ψ/inbox/loose.md']);
    expect((await ask('GET', 'verify?check=false', headers)).status).toBe(400);
    expect((await ask('HEAD', 'verify?check=false', headers)).status).toBe(400);
    expect((await ask('HEAD', 'verify', headers)).status).toBe(200);
  }
  expect(marks()).toEqual(START);
});

test('POST check:false marks the live rows of files that are gone, and leaves every other row as it is', async () => {
  const run = await ask('POST', 'verify', master, { check: false });
  expect([run.status, JSON.parse(run.text).fixed_orphans]).toEqual([200, 2]);
  expect(marks()).toEqual([{ id: 'gone', superseded_by: '_verified_orphan' }, { id: 'gone-dir', superseded_by: '_verified_orphan' }, ...START]);
  expect(JSON.parse((await ask('POST', 'verify', master, { check: false })).text).fixed_orphans).toBeUndefined();
});

test('an open local server: the person at the machine runs it, a page of another site does not', async () => {
  const undo = setEnv(OPEN_LOCAL);
  try {
    expect((await ask('GET', 'verify', { host: 'localhost:47000' })).status).toBe(200);
    expect((await ask('POST', 'verify', { host: 'localhost:47000' }, { check: false })).status).toBe(200);
    expect((await ask('POST', 'verify', { host: 'localhost:47000', origin: 'https://zz.example.test' }, { check: false })).status).toBe(403);
  } finally { undo(); }
});

test('over MCP a member token neither sees nor runs oracle_verify', async () => {
  const { memberRefusal, memberSees } = await import('@/mcp/member-policy.ts');
  const extra = { authInfo: { clientId: 'member:ann@acme.test', extra: { tenant: 'acme', scope: 'write' } } };
  expect([memberSees(extra, { name: 'oracle_verify', readOnly: false }), memberRefusal(extra, { name: 'oracle_verify', readOnly: false })?.includes('admin only')]).toEqual([false, true]);
  expect(memberSees(undefined, { name: 'oracle_verify', readOnly: false })).toBe(true);
});
