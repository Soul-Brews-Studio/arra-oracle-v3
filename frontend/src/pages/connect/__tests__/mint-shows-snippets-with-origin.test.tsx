// After the button the token is shown once, with a ready setup for Claude Code, Codex, Cursor and Claude Desktop, built on the page's own origin + /mcp.
import { afterEach, expect, test } from 'bun:test';
import { mcpUrl, snippets } from '../connect-model';
import { ORIGIN, drawConnect, me } from './kit';

const TOKEN = 'arra_m_TestTokenValue';
const g = globalThis as Record<string, unknown>;
afterEach(() => { delete g.window; });

test('the url is window.location.origin + the path the server gave', () => {
  g.window = { location: { origin: ORIGIN } };
  expect(mcpUrl('/mcp', undefined, '/api')).toBe(`${ORIGIN}/mcp`); // Studio served by the server: its API is on the page's own origin
  expect(mcpUrl('/mcp', undefined, `${ORIGIN}/api`)).toBe(`${ORIGIN}/mcp`);
  expect(mcpUrl(undefined, undefined, '/api')).toBe(`${ORIGIN}/mcp`);
  expect(mcpUrl('/mcp', 'https://other.test', '/api')).toBe('https://other.test/mcp');
});

test('a Studio opened against another host (?host=) points the AI at that host', () => {
  expect(mcpUrl('/mcp', ORIGIN, 'https://arra.acme.test:47778/api')).toBe('https://arra.acme.test:47778/mcp');
});

test('the four setups carry the url and the token', () => {
  const [claude, codex, cursor, desktop] = snippets(`${ORIGIN}/mcp`, TOKEN);
  expect(claude.text).toBe(`claude mcp add --transport http arra ${ORIGIN}/mcp --header "Authorization: Bearer ${TOKEN}"`);
  expect(codex.text).toContain('[mcp_servers.arra]');
  expect(codex.text).toContain(`url = "${ORIGIN}/mcp"`);
  expect(codex.text).toContain(`Bearer ${TOKEN}`);
  expect(JSON.parse(cursor.text).mcpServers.arra).toEqual({ url: `${ORIGIN}/mcp`, headers: { Authorization: `Bearer ${TOKEN}` } });
  expect(JSON.parse(desktop.text).mcpServers.arra.args).toContain(`${ORIGIN}/mcp`);
  expect([claude, codex, cursor, desktop].map((s) => s.key)).toEqual(['claude', 'codex', 'cursor', 'desktop']);
});

test('the page shows the token once, the four setups, and a copy button for each (and one for the token)', () => {
  const minted = { token: TOKEN, id: 'mt_1', login: 'ann@acme.test', tenant: 'default', mcpPath: '/mcp', scope: 'read' as const };
  const markup = drawConnect({ minted });
  expect(markup).toContain('Copy it now. It is shown only once');
  expect(markup).toMatch(/data-token[^>]*>arra_m_TestTokenValue</);
  for (const app of ['claude', 'codex', 'cursor', 'desktop']) expect(markup).toContain(`data-snippet="${app}"`);
  expect(markup).toContain(`claude mcp add --transport http arra ${ORIGIN}/mcp --header &quot;Authorization: Bearer ${TOKEN}&quot;`);
  expect(markup.match(/data-copy/g)).toHaveLength(5);
});

test('with no token minted, no token panel and no snippet', () => {
  const markup = drawConnect({ me: me() });
  expect(markup).not.toContain('data-token-panel');
  expect(markup).not.toContain('claude mcp add');
});
