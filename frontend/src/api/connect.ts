import { API_BASE } from './oracle';

/** "Connect my AI": per-person MCP tokens (GET/POST /api/connect/*, src/routes/connect/). A token is shown once, here and nowhere else. */
export type ConnectScope = 'read' | 'write';
export interface ConnectToken { id: string; created_at: number; last_used_at: number | null; scope: ConnectScope; revoked: boolean }
/** `blocked`: an admin removed this login from the space (an admin's revoke of another person does it); Connect is refused until unblocked. */
export interface ConnectMember extends ConnectToken { login: string; name: string; created_by: string; blocked?: boolean }
export interface ConnectMe { identity: { login: string; name: string } | null; isAdmin: boolean; storeAdmin?: boolean; tenant: string; tokens: ConnectToken[] }
export interface MintedToken { token: string; id: string; login: string; tenant: string; mcpPath: string; scope: ConnectScope }
export interface CreatedInvite { code: string; url: string; scope: ConnectScope; tenant: string; expiresAt: number }

export interface ConnectClient {
  me(): Promise<ConnectMe>;
  mint(input?: { invite?: string; name?: string }): Promise<MintedToken>;
  members(): Promise<ConnectMember[]>;
  revoke(id: string): Promise<void>;
  unblock(id: string): Promise<void>;
  setScope(id: string, scope: ConnectScope): Promise<void>;
  createInvite(input?: { scope?: ConnectScope; days?: number }): Promise<CreatedInvite>;
}

async function call<T>(path: string, init?: { method: 'POST'; body?: unknown }): Promise<T> {
  const res = await fetch(`${API_BASE}/connect${path}`, init ? { method: init.method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(init.body ?? {}) } : undefined);
  const body = await res.json().catch(() => ({})) as { error?: string };
  if (!res.ok) throw new Error(body.error || `answered ${res.status}`);
  return body as T;
}

export const connectClient: ConnectClient = {
  me: () => call<ConnectMe>('/me'),
  mint: (input) => call<MintedToken>('/token', { method: 'POST', body: input }),
  members: async () => (await call<{ members: ConnectMember[] }>('/members')).members,
  revoke: async (id) => { await call(`/members/${encodeURIComponent(id)}/revoke`, { method: 'POST' }); },
  unblock: async (id) => { await call(`/members/${encodeURIComponent(id)}/unblock`, { method: 'POST' }); },
  setScope: async (id, scope) => { await call(`/members/${encodeURIComponent(id)}/scope`, { method: 'POST', body: { scope } }); },
  createInvite: (input) => call<CreatedInvite>('/invites', { method: 'POST', body: input }),
};
