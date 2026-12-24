// GET /api/indexer/vaults: where the vaults are on the machine is told to the owner only; projects and numbers to everybody.
import { beforeAll, expect, test } from 'bun:test';
import { setEnv } from '@tests/_support/env-undo.ts';
import { admin, appHere, code, master, OPEN_LOCAL, OTHERS, put, root } from '@tests/_support/file-owner-kit.ts';

let ask: Awaited<ReturnType<typeof appHere>>;
beforeAll(async () => {
  put('github.com/acme/app/ψ/memory/learnings/a.md', '# a\n');
  put('github.com/acme/relic/ψ/memory/learnings/a.md', '# a\n');
  ask = await appHere();
}, 60_000);

test('not the owner: no path of this machine, and the numbers stay', async () => {
  for (const [who, headers] of Object.entries(OTHERS)) {
    const { status, text } = await ask('GET', 'indexer/vaults', headers);
    expect([who, text.includes(root), text.includes('acme/relic')]).toEqual([who, false, false]);
    if (status !== 200) continue; // a space without its token gets nothing at all
    const scan = JSON.parse(text);
    expect(scan.roots).toEqual([]);
    expect(scan.vaults).toEqual([expect.objectContaining({ project: 'github.com/acme/app', root: '', psiDir: '', files: 1 })]);
    expect(scan.totals.files).toBe(1);
  }
  expect((await ask('GET', 'indexer/vaults')).status).toBe(200);
});

test("the owner, over the token or the admin's login in Studio, and the person at an open local machine: the folders too", async () => {
  const places = async (headers: Record<string, string>) => { const scan = JSON.parse((await ask('GET', 'indexer/vaults', headers)).text); return [scan.roots, scan.vaults[0].psiDir]; };
  for (const headers of [master, admin]) expect(await places(headers)).toEqual([[code], `${code}/github.com/acme/app/ψ`]);
  const undo = setEnv(OPEN_LOCAL);
  try { expect((await places({ host: 'localhost:47000' }))[0]).toEqual([code]); } finally { undo(); }
});
