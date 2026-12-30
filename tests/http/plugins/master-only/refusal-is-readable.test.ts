// A Studio on another, allowed origin can read why it was refused. What it asked for stays unreadable to it, and an origin that is not on the list gets nothing.
import { afterEach, expect, test } from 'bun:test';
import { MASTER, bearer, masterKit } from './kit.ts';

const ALLOWED = 'http://localhost:3000';
let kit: Awaited<ReturnType<typeof masterKit>>;
afterEach(() => kit.close());
const cors = (res: Response) => res.headers.get('access-control-allow-origin');
const ask = (origin: string, headers: Record<string, string> = {}) => kit.askServer('GET', '/api/v1/lens/sessions/abc', { headers: { origin, ...headers } });

test('the refusal of a closed route', async () => {
  kit = await masterKit({ ORACLE_MCP_HTTP_TOKEN: MASTER });
  const refused = await ask(ALLOWED);
  expect([refused.status, cors(refused), refused.headers.get('vary')]).toEqual([401, ALLOWED, 'Origin']);
  expect(cors(await ask('https://zz-other.example'))).toBeNull();
  const answered = await ask(ALLOWED, bearer(MASTER));
  expect([answered.status, cors(answered)]).toEqual([200, null]);
});

test('the refusal of the API token layer', async () => {
  kit = await masterKit({ ARRA_API_TOKEN: 'made-up-api-token' });
  const refused = await kit.askServer('GET', '/api/v1/zz-run/list', { headers: { origin: ALLOWED } });
  expect([refused.status, cors(refused)]).toEqual([401, ALLOWED]);
});
