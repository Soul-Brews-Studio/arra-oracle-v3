// Every write under /api/connect, from the route table: a login that a script just carries along, and a program without anything, change nothing there. From
// Studio's own page a person changes their own token, and an admin what is the space's. The whole server as it is mounted, made-up people.
import { expect, test } from 'bun:test';
import { mount } from '@tests/http/admin-surface/mounted.ts';
import { HOST, login, MASTER, OWN_PAGE, type Headers_ } from '@tests/http/server-wide/kit.ts';
import { scanRoutes } from '../../../scripts/gen-routes.ts';

const { serve } = await mount({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test' });
const { db, memberBlocks, memberInvites, memberTokens } = await import('@/db/index.ts');

const MINT = 'POST /api/connect/token', REVOKE = 'POST /api/connect/members/:id/revoke';
/** What each write changes, and whose it is. A route that is not named here fails the first test. */
const CHANGES: Record<string, string> = {
  'POST /api/connect/invites': "the space's: a new way in", [MINT]: "the login's own token; the one it had ends", [REVOKE]: "a token ends: one's own, or for an admin anybody's, whose login is then blocked",
  'POST /api/connect/members/:id/scope': "the space's: what a token may do", 'POST /api/connect/members/:id/unblock': "the space's: a block is lifted",
};
const boss = login('boss@acme.test'), ann = login('ann@acme.test'), zed = login('zed@acme.test'), inStudio = (who: Headers_) => ({ ...who, ...OWN_PAGE });

async function ask(name: string, id: string, headers: Headers_) {
  const [method, path] = name.split(' ') as [string, string], at = path.replace('/api/', '/api/v1/').replace(':id', id);
  const res = await serve(new Request(`http://${HOST}${at}`, { method, headers: { host: HOST, 'x-arra-peer-ip': '127.0.0.1', 'content-type': 'application/json', ...headers }, body: JSON.stringify(name.endsWith('/scope') ? { scope: 'write' } : {}) }));
  return { status: res.status, body: await res.json() as { id: string } };
}
const state = () => JSON.stringify([memberTokens, memberInvites, memberBlocks].map((table) => db.select().from(table as typeof memberTokens).all()));
/** The owner and a member with a live token each, and a person an admin removed. */
async function sow(): Promise<Record<string, string>> {
  for (const table of [memberTokens, memberInvites, memberBlocks]) db.delete(table).run();
  const mint = async (who: Headers_) => (await ask(MINT, '', inStudio(who))).body.id;
  const ids = { "the owner's": await mint(boss), "the member's": await mint(ann), "a removed person's": await mint(login('bob@acme.test')) };
  await ask(REVOKE, ids["a removed person's"], inStudio(boss));
  return ids;
}
/** The writes that changed something for this caller, each on a fresh start; and every status. */
async function walk(headers: Headers_) {
  const changed: string[] = [], refused: boolean[] = [];
  for (const name of Object.keys(CHANGES)) for (const whose of name.includes(':id') ? ["the owner's", "the member's", "a removed person's"] : ['']) {
    const ids = await sow(), before = state();
    refused.push([401, 403].includes((await ask(name, ids[whose] ?? '', headers)).status));
    if (state() !== before) changed.push(`${name.split('/').pop()} ${whose}`.trim());
  }
  return { changed, refused: refused.every(Boolean) };
}

test('the route table has no write that is not named here', () => {
  expect(scanRoutes().routes.filter((r) => r.path.startsWith('/api/connect') && r.method !== 'GET').map((r) => `${r.method} ${r.path}`).sort()).toEqual(Object.keys(CHANGES).sort());
});

for (const [who, headers] of Object.entries({ "the admin's login": boss, 'the login of a member who is no admin': ann, "a stranger's login": zed, 'nothing': {} })) test(`a plain request with ${who}: every one is refused and nothing changes`, async () => {
  expect(await walk(headers)).toEqual({ changed: [], refused: true });
}, 30_000);

test("from Studio's own page: a person's own token is theirs, the rest is an admin's", async () => {
  expect((await walk(inStudio(zed))).changed).toEqual(['token']); // a token of their own, read only: docs/connect-my-ai.md
  expect((await walk(inStudio(ann))).changed).toEqual(['token', "revoke the member's"]);
  expect((await walk(inStudio(boss))).changed).toEqual(['invites', 'token', "revoke the owner's", "revoke the member's", "scope the owner's", "scope the member's", "unblock a removed person's"]);
}, 30_000);
