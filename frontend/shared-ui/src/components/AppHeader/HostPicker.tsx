import { clearStoredHost, hostLabel, isDefault, setManuallyDisconnected, setStoredHost } from '../../host';
import { localStore, idbStore } from '../../cache';
import { askText } from '../AppDialog';
import { UI } from '../../ui-classes';

/** Ask for a new Oracle host in an in-app dialog (no browser prompt). Returns false on Cancel. Empty = default. */
export async function askHost(): Promise<boolean> {
  const next = await askText({
    title: 'Change Oracle host',
    body: 'The arra server this Studio talks to. Leave empty for the default, localhost:47778.',
    value: isDefault ? '' : hostLabel().replace(' (default)', ''),
    placeholder: 'localhost:47778',
    examples: ['localhost:47778', 'http://<machine>.<tailnet>.ts.net:47778', 'https://oracle.example.com'],
    confirm: 'Connect',
  });
  if (next === null) return false;
  setManuallyDisconnected(false); // picking a host is an explicit connect intent
  if (next === '') clearStoredHost();
  else setStoredHost(next);
  window.location.reload();
  return true;
}

/**
 * Pill button showing the current Oracle host, plus a "Disconnect" button.
 *
 * HostPicker only ever renders while BackendGate has let the app through
 * (Disconnect lives INSIDE the gate) — so being visible at all means we are
 * currently connected, regardless of which host. Disconnect therefore always
 * shows, not just for a non-default host: it sets the manually-disconnected
 * flag so BackendGate stops probing ANY backend (not even the default) until
 * the user explicitly hits Connect in the gate screen — "stay off until I say
 * so", not an auto-reconnect to whatever's reachable. It also resets the host
 * pointer to default and clears the shared-ui cache (host-agnostic keys would
 * otherwise serve stale data from the old backend after a future reconnect).
 */
export function HostPicker() {
  const onClick = () => { void askHost(); };

  const onDisconnect = async (e: React.MouseEvent) => {
    e.stopPropagation();
    clearStoredHost();
    setManuallyDisconnected(true);
    await Promise.allSettled([localStore.clear(), idbStore.clear()]);
    window.location.reload();
  };

  return (
    <div className="flex items-center gap-1">
      <button
        onClick={onClick}
        title={`Click to change host. Currently: ${hostLabel()}`}
        className={`${UI.btn} gap-1.5 ${
          isDefault ? '' : 'border-accent/40 bg-accent/10 text-accent hover:bg-accent/20'
        }`}
      >
        <span
          className={`w-1.5 h-1.5 rounded-full ${isDefault ? 'bg-text-muted' : 'bg-accent animate-pulse'}`}
        />
        <span className="max-w-[220px] truncate">{hostLabel()}</span>
      </button>
      <button
        onClick={onDisconnect}
        title="Disconnect — stop connecting to any backend until you reconnect"
        className={UI.btnDanger}
      >
        Disconnect
      </button>
    </div>
  );
}
