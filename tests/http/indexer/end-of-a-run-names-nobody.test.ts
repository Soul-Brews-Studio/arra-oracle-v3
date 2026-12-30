/**
 * The end of an index run names other spaces, their files and the list of private spaces to the owner of the server alone: on the machine, or with the
 * master token (src/indexer/left-for.ts). A space that starts a run with its own token gets numbers, else it learns which private spaces there are.
 */
import { afterAll, beforeEach, expect, spyOn, test } from 'bun:test';
import { clear, write } from '@tests/_support/move-notes-kit.ts';
import { routesOf } from '@tests/_support/note-writers-kit.ts';
import { emptyDatabase, headers, learn, privateList, run } from '@tests/_support/rebuild-kit.ts';

const reindexRoute = (await import('@/routes/indexer/reindex.ts')).default as never as { app?: never };
const { Elysia } = await import('elysia');
const post = routesOf(new Elysia().use((reindexRoute.app ?? reindexRoute) as never) as never);
const KEYS = ['ORACLE_MCP_HTTP_TOKEN', 'ORACLE_TENANT_TOKENS'] as const, saved = KEYS.map((key) => process.env[key]);
const MASTER = { authorization: 'Bearer master-for-tests' };
const put = (values: Array<string | undefined>) => KEYS.forEach((key, i) => { if (values[i] === undefined) delete process.env[key]; else process.env[key] = values[i]; });
beforeEach(() => { clear(); emptyDatabase(); privateList('quokka,numbat'); put(['master-for-tests', 'quokka=quokka-test-token,numbat=numbat-test-token']); });
afterAll(() => { put(saved); privateList('quokka'); });

/** Files of the other private space, one of them in quokka's folder, and one nobody can place. */
async function sow(): Promise<void> {
  await learn('default', 'a pebble'); await learn('quokka', 'a mossgate');
  write('ψ/tenants/numbat/memory/learnings/2026-12-01_theirs.md', '---\narra_space: numbat\narra_private: true\n---\n\nwords of theirs\n');
  write('ψ/tenants/quokka/memory/learnings/2026-12-01_strange.md', '---\narra_space: numbat\narra_private: true\n---\n\nwords of theirs\n');
  write('ψ/memory/learnings/2026-12-01_carried.md', '---\narra_space: numbat\narra_private: true\n---\n\nwords of theirs\n');
}
const reindex = async (as: Record<string, string>) => { const { status, body } = await post('POST', '/api/indexer/reindex', {}, as); return { status, left: (body.left ?? []) as string[], text: JSON.stringify(body) }; };

test('with its own token a space hears how many files in its folder nobody can place, and not whose they may be', async () => {
  await sow();
  const log = spyOn(console, 'log').mockImplementation(() => {});
  const { status, left, text } = await reindex(headers('quokka')), logged = log.mock.calls.join('\n');
  log.mockRestore();
  expect(status).toBe(200);
  expect(logged).toContain('1 file(s) say that they are private, and not clearly whose'); // the server's log: no names either
  expect(logged).not.toMatch(/numbat|theirs|strange|carried|PRIVATE_SPACES/);
  expect(left.filter((line) => /^1 file\(s\) say that they are private, and not clearly whose/.test(line))).toHaveLength(1);
  expect(text).not.toMatch(/numbat|theirs|strange|carried|PRIVATE_SPACES|tenants/);
});

for (const [who, as] of [['of quokka', { ...MASTER, ...headers('quokka') }], ['of the default space', MASTER]] as const) {
  test(`with the master token the end of a run ${who} names the space and the file`, async () => {
    await sow();
    const { status, left, text } = await reindex(as);
    expect([status, text]).toEqual([200, expect.stringContaining('numbat')]);
    expect(left.at(-1)).toMatch(/^In no index yet: .*numbat [12].*ORACLE_TENANT_ID=numbat bun run index/);
  });
}

test('so does a run on the machine', async () => {
  await sow();
  expect((await run('quokka')).join('\n')).toContain('2026-12-01_strange.md (quokka or numbat)');
});

test('a server without any token lets every program start a run: the answer has numbers only', async () => {
  await sow();
  put([undefined, undefined]);
  privateList(undefined); // a private space without a token is refused at the start
  const { status, left, text } = await reindex({});
  expect(status).toBe(200);
  expect(left.join('\n')).toMatch(/^1 file\(s\) say that they are private/m); // the one it met: what lies in the others' folders is not counted for him
  expect(text).not.toMatch(/numbat|quokka|theirs|strange|carried|PRIVATE_SPACES/);
});
