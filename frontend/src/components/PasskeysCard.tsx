import { UI, askConfirm } from '@ui-oracle/shared-ui';
import { useEffect, useState } from 'react';
import { useIsAdmin } from '../hooks/useIsAdmin';
import { addPasskey, listPasskeys, passkeyBlocker, removePasskey, type Passkey } from '../api/passkey';

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : 'never');

/** Settings card: the passkeys that can sign in to this arra, and a button to add one. The server takes a setup code for that, and the master token to remove one (#3388). */
export function PasskeysCard({ admin: given }: { admin?: boolean } = {}) {
  const asked = useIsAdmin();
  const admin = given ?? asked;
  const [keys, setKeys] = useState<Passkey[]>([]);
  const [rpId, setRpId] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const blocker = passkeyBlocker();

  async function refresh() {
    try {
      const d = await listPasskeys();
      setKeys(d.passkeys);
      setRpId(d.rpId);
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    }
  }
  useEffect(() => { refresh(); }, []);

  async function add() {
    setBusy(true); setNote(null);
    try {
      const k = await addPasskey(label.trim() || navigator.platform || 'passkey', code);
      setNote({ ok: true, text: `Added "${k.label}" for ${k.rpId}.` });
      setLabel(''); setCode('');
      await refresh();
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    } finally { setBusy(false); }
  }

  async function remove(k: Passkey) {
    if (!(await askConfirm({ title: `Remove the passkey "${k.label}"?`, body: 'It will no longer sign in here.', confirm: 'Remove', danger: true }))) return;
    try { await removePasskey(k.id); await refresh(); } catch (e) { setNote({ ok: false, text: (e as Error).message }); }
  }

  const input = UI.input;
  const here = keys.filter((k) => !rpId || k.rpId === rpId);

  return (
    <div className={`${UI.card} mb-6`}>
      <h2 className="text-lg font-semibold text-text-primary mb-2">Passkeys</h2>
      <p className="text-text-secondary text-sm mb-4">
        Sign in with Touch ID, Face ID, Windows Hello, your phone or a security key. A passkey works only on
        the address it was made on{rpId ? <> (this page: <code className="text-text-primary">{rpId}</code>)</> : null}.
      </p>

      {note && (
        <div className={`px-4 py-3 rounded-lg text-sm mb-4 ${note.ok ? 'bg-[rgba(34,197,94,0.1)] text-[#22c55e]' : 'bg-[rgba(239,68,68,0.1)] text-[#ef4444]'}`}>
          {note.text}
        </div>
      )}

      {here.length > 0 && (
        <ul className="flex flex-col gap-2 mb-5">
          {here.map((k) => (
            <li key={k.id} className="flex items-center justify-between gap-3 border border-border rounded-lg px-3.5 py-2.5">
              <div className="flex flex-col">
                <span className="text-[15px] text-text-primary">{k.label}</span>
                <span className="text-xs text-text-muted">
                  {k.backedUp ? 'synced' : 'this device only'} · added {when(k.createdAt)} · last used {when(k.lastUsedAt)}
                </span>
              </div>
              {admin && <button type="button" onClick={() => remove(k)} className={UI.btnDanger}>
                Remove
              </button>}
            </li>
          ))}
        </ul>
      )}

      {!admin && <p data-admin-only className="text-[13px] text-text-muted mb-3">Removing a passkey takes the server's master token.</p>}
      {blocker ? (
        <p className="text-[13px] text-text-muted">{blocker}</p>
      ) : (
        <div className="flex flex-col gap-3">
          <input className={input} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Name for this passkey (e.g. MacBook Touch ID)" />
          <input className={input} value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" placeholder="Setup code (8 digits)" />
          <div>
            <button type="button" onClick={add} disabled={busy || (!admin && !code.trim())}
              className={UI.btnPrimary}>
              {busy ? 'Waiting for your passkey…' : 'Add a passkey'}
            </button>
          </div>
          <p className="text-[13px] text-text-muted">
            A passkey signs in to every space, so adding one takes a one-time setup code, for an admin too. The arra machine shows it:{' '}
            <code className="text-text-primary break-all">curl -s http://127.0.0.1:47778/api/v1/auth/passkey/setup-code</code>. At that machine
            itself, while the sign-in is off, no code is needed.
          </p>
        </div>
      )}
    </div>
  );
}
