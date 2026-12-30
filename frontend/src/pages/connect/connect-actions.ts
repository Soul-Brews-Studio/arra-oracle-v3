import type { ConnectClient, ConnectMe, ConnectMember, ConnectScope, CreatedInvite, MintedToken } from '../../api/connect';

/** Everything the Connect page shows that changes: the container keeps it, the actions below change it. */
export interface ConnectState {
  status: 'loading' | 'ready' | 'error';
  me: ConnectMe | null;
  members: ConnectMember[];
  minted: MintedToken | null;
  invite: CreatedInvite | null;
  name: string;
  busy: boolean;
  error: string;
}

export const initialConnectState: ConnectState = { status: 'loading', me: null, members: [], minted: null, invite: null, name: '', busy: false, error: '' };

const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/** The page's glue, with no React in it: each action calls the server through `client` and writes what changed with `patch`. */
export function connectActions(client: ConnectClient, inviteCode: string, get: () => ConnectState, patch: (change: Partial<ConnectState>) => void) {
  const load = async () => {
    const me = await client.me();
    patch({ me, members: me.isAdmin ? await client.members() : [] });
  };
  // one action at a time; its failure is said on the page, its success reloads who and what
  const act = async (work: () => Promise<void>) => {
    patch({ busy: true, error: '' });
    try { await work(); await load(); } catch (cause) { patch({ error: messageOf(cause) }); } finally { patch({ busy: false }); }
  };
  return {
    start: () => load().then(() => patch({ status: 'ready' }), () => patch({ status: 'error' })),
    mint: () => act(async () => { patch({ minted: await client.mint(inviteCode ? { invite: inviteCode, name: get().name.trim() } : {}) }); }),
    revoke: (id: string) => act(async () => { await client.revoke(id); if (get().minted?.id === id) patch({ minted: null }); }),
    unblock: (id: string) => act(() => client.unblock(id)),
    setScope: (id: string, scope: ConnectScope) => act(() => client.setScope(id, scope)),
    createInvite: () => act(async () => { patch({ invite: await client.createInvite() }); }),
    setName: (name: string) => patch({ name }),
  };
}
