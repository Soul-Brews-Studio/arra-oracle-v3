// 390 px: the page never scrolls sideways and has no side stripes. Read from the markup the page draws with a token, an admin table and an invite.
import { expect, test } from 'bun:test';
import { drawConnect, me, member } from './kit';

const minted = { token: 'arra_m_' + 'x'.repeat(43), id: 'mt_1', login: 'l', tenant: 'default', mcpPath: '/mcp', scope: 'read' as const };
const invite = { code: 'arra_i_' + 'y'.repeat(43), url: '/connect?invite=arra_i_' + 'y'.repeat(43), scope: 'read' as const, tenant: 'default', expiresAt: 1 };
const markup = drawConnect({ me: me({ isAdmin: true }), minted, members: [member('mt_a', 'a-very-long-login-name@a-very-long-company-name.example.test')], invite });

test('long tokens, links and commands wrap; no wide table, no horizontal scroller, no fixed minimum width', () => {
  expect(markup).not.toMatch(/overflow-x-(auto|scroll)/);
  expect(markup).not.toMatch(/min-w-\[\d+px\]/);
  expect(markup).not.toMatch(/<table/);
  for (const hook of ['data-token', 'data-invite-link']) expect(markup).toMatch(new RegExp(`${hook}[^>]*class="[^"]*break-all`));
  expect(markup.match(/<pre[^>]*whitespace-pre-wrap break-all/g)).toHaveLength(4);
});

test('full borders on every card, and no side stripe (border-l / border-r accents)', () => {
  expect(markup).toContain('rounded-xl border border-border');
  expect(markup).not.toMatch(/border-(l|r|s|e)(-\d+)?[\s"]/);
});
