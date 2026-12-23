import { askConfirm } from '@ui-oracle/shared-ui';
import { listPasskeys, type Passkey } from '../api/passkey';

/** The passkeys there are, on every host: each of them opens a sign-in that is switched on after it was made. */
export function PasskeysOpenToo({ keys }: { keys: Passkey[] }) {
  return (
    <div data-passkeys-open-too>
      Passkeys made before the sign-in is switched on open it too. Remove the ones you do not know: that takes the server's master token.
      <ul className="mt-3 flex flex-col gap-1.5">
        {keys.map((k) => (
          <li key={k.id}>
            <span className="text-text-primary">{k.label}</span> · {k.rpId} · made {new Date(k.createdAt).toLocaleDateString()}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Asked before a sign-in is switched on. Without a passkey there is nothing to say; a list that cannot be read is said, never taken for an empty one. */
export async function okToLock(): Promise<boolean> {
  const ask = (body: Parameters<typeof askConfirm>[0]['body']) => askConfirm({ title: 'Switch the sign-in on?', body, confirm: 'Switch it on' });
  let keys: Passkey[];
  try { keys = (await listPasskeys()).passkeys; } catch (e) {
    return ask(`Passkeys made before the sign-in is switched on open it too, and the list of them could not be read: ${(e as Error).message}`);
  }
  return keys.length === 0 || ask(<PasskeysOpenToo keys={keys} />);
}
