import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { connectClient, type ConnectClient, type ConnectMe, type ConnectMember, type CreatedInvite, type MintedToken } from '../../api/connect';
import { ConnectView } from './ConnectView';
import { inviteFromSearch, mcpUrl } from './connect-model';

const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/** Route /connect: "Connect my AI". The state lives here; ConnectView draws it. `client` is the server (a test passes its own). */
export function Connect({ client = connectClient }: { client?: ConnectClient }) {
  const inviteCode = inviteFromSearch(useLocation().search);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [me, setMe] = useState<ConnectMe | null>(null);
  const [members, setMembers] = useState<ConnectMember[]>([]);
  const [minted, setMinted] = useState<MintedToken | null>(null);
  const [invite, setInvite] = useState<CreatedInvite | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const next = await client.me();
    setMe(next);
    setMembers(next.isAdmin ? await client.members() : []);
  }, [client]);

  useEffect(() => { load().then(() => setStatus('ready'), () => setStatus('error')); }, [load]);

  // one action at a time; its failure is said on the page, its success reloads who and what
  const act = async (work: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await work(); await load(); } catch (cause) { setError(messageOf(cause)); } finally { setBusy(false); }
  };

  return <ConnectView status={status} me={me} minted={minted} url={mcpUrl(minted?.mcpPath)} members={members} invite={invite} inviteCode={inviteCode} name={name} busy={busy} error={error}
    onName={setName}
    onMint={() => void act(async () => { setMinted(await client.mint(inviteCode ? { invite: inviteCode, name: name.trim() } : {})); })}
    onRevoke={(id) => void act(async () => { await client.revoke(id); if (minted?.id === id) setMinted(null); })}
    onScope={(id, scope) => void act(() => client.setScope(id, scope))}
    onInvite={() => void act(async () => { setInvite(await client.createInvite()); })} />;
}
