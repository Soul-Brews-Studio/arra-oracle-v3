// The page about who is trusted tells somebody who updates what to change, and tells nobody what is still open.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const page = readFileSync('docs/admin-trust.md', 'utf8');
const part = (title: string) => page.split(`\n## ${title}`)[1]?.split('\n## ')[0] ?? '';

test('After the update: what stops working without the token, and what to set', () => {
  for (const words of ['chat-channel', 'chat-bridge', 'ARRA_TOKEN', 'oracle_ask', '/api/watcher/status', '/api/memory/recall', 'tailscale serve', 'Memories 0', 'another origin', '/api/fleet-log', 'Fleet Log', 'Sessions', '/api/memory/stats', '/api/plugins/skills', '/api/plugins/signal', '/api/plugins/oracle-dig', '/api/watcher/start', 'where neither `ARRA_API_TOKEN` nor `ARRA_API_KEY` is set']) expect([words, part('After the update').includes(words)]).toEqual([words, true]);
});

test('advice only', () => {
  expect(page).not.toMatch(/known open point|known limit/i);
  expect(part('Plugin routes for the owner only') + part('After the update')).not.toMatch(/open before|were open|no longer|an older (one|version)|whole tables|used to|not updated/i);
  expect(page).toContain('leave `ARRA_ADMIN_LOGINS` empty');
});

test('which token goes where', () => {
  expect(part('Clients')).toMatch(/`ORACLE_MCP_HTTP_TOKEN`[^.]* only to a server on this machine/);
  expect(page).not.toContain('(the token goes to no other)');
});
