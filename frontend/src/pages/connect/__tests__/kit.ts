// The "Connect my AI" page tests: props for ConnectView, a drawn page, a fake server that records each request.
import '../../../components/__tests__/mode-kit';
import { createElement, isValidElement, type ReactNode } from 'react';
import { draw } from '../../../components/__tests__/mode-kit';
import type { ConnectMe, ConnectMember } from '../../../api/connect';
import { ConnectView, type ConnectViewProps } from '../ConnectView';

export const ANN = { login: 'ann@acme.test', name: 'Ann Lee' };
export const ORIGIN = 'https://studio.acme.test';
const noop = () => {};

export const me = (over: Partial<ConnectMe> = {}): ConnectMe => ({ identity: ANN, isAdmin: false, tenant: 'default', tokens: [], ...over });
export const member = (id: string, login: string, over: Partial<ConnectMember> = {}): ConnectMember => ({
  id, login, name: login.split('@')[0], scope: 'read', created_at: Date.UTC(2026, 11, 21, 3, 0), last_used_at: null, revoked: false, created_by: login, ...over,
});

export const props = (over: Partial<ConnectViewProps> = {}): ConnectViewProps => ({
  status: 'ready', me: me(), minted: null, url: `${ORIGIN}/mcp`, members: [], invite: null, inviteCode: '', name: '', busy: false, error: '',
  onName: noop, onMint: noop, onRevoke: noop, onUnblock: noop, onScope: noop, onInvite: noop, ...over,
});

export const drawConnect = (over: Partial<ConnectViewProps> = {}, at = '/connect') => draw(createElement(ConnectView, props(over)), at);

/** Every element of a tree (function components are not expanded): to find a button and call its handler. */
export function elementsOf(node: ReactNode, out: Array<{ type: unknown; props: Record<string, any> }> = []) {
  if (Array.isArray(node)) node.forEach((child) => elementsOf(child, out));
  else if (isValidElement(node)) { const el = node as { type: unknown; props: Record<string, any> }; out.push(el); elementsOf(el.props.children, out); }
  return out;
}

/** Replace fetch with a server that records each request (method, path, body) and answers `answer`. */
export function fakeServer(answer: unknown = {}, status = 200) {
  const asked: Array<{ method: string; path: string; body: unknown }> = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string }) => {
    asked.push({ method: init?.method ?? 'GET', path: new URL(String(input), 'http://studio.test').pathname, body: init?.body ? JSON.parse(init.body) : undefined });
    return Response.json(answer, { status });
  }) as unknown as typeof fetch;
  return { asked, restore: () => { globalThis.fetch = real; } };
}
