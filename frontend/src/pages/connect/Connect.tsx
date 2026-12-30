import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { connectClient, type ConnectClient } from '../../api/connect';
import { ConnectView } from './ConnectView';
import { connectActions, initialConnectState, type ConnectState } from './connect-actions';
import { inviteFromSearch, mcpUrl } from './connect-model';

/** Route /connect: "Connect my AI". The state lives here; connect-actions.ts changes it and ConnectView draws it. `client` is the server (a test passes its own). */
export function Connect({ client = connectClient }: { client?: ConnectClient }) {
  const inviteCode = inviteFromSearch(useLocation().search);
  const [state, setState] = useState<ConnectState>(initialConnectState);
  const latest = useRef(state);
  const actions = useMemo(() => connectActions(client, inviteCode, () => latest.current, (change) => { latest.current = { ...latest.current, ...change }; setState(latest.current); }), [client, inviteCode]);

  useEffect(() => { void actions.start(); }, [actions]);

  return <ConnectView {...state} url={mcpUrl(state.minted?.mcpPath)} inviteCode={inviteCode}
    onName={actions.setName}
    onMint={() => void actions.mint()}
    onRevoke={(id) => void actions.revoke(id)}
    onUnblock={(id) => void actions.unblock(id)}
    onScope={(id, scope) => void actions.setScope(id, scope)}
    onInvite={() => void actions.createInvite()} />;
}
