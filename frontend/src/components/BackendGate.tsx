import { useCallback, useEffect, useState } from 'react';
import { API_BASE } from '../api/oracle';
import { UI, useSpaceRefusal, useT } from '@ui-oracle/shared-ui';
import { activeHost, askHost, hostLabel, isManuallyDisconnected, setManuallyDisconnected } from '../api/host';
import { BlockedLanding } from './BlockedLanding';
import { BusyBanner } from './BusyBanner';
import { localNetworkPermission, needsLocalNetwork, type LocalNetworkState } from './local-network';
import { RefusedBanner } from './RefusedBanner';
import { RefusedLanding } from './RefusedLanding';

/**
 * 'disconnected' — the user clicked Disconnect. No probe has run (or will
 *                  run) for this backend until they explicitly hit Connect —
 *                  this is a deliberate stop, not a connectivity failure, so
 *                  it must never be confused with 'down'/'stuck' messaging.
 * 'down'          — nothing answered the connection at all.
 * 'stuck'         — something IS listening but never served a healthy
 *                  response. A wedged backend holds its port open, so
 *                  treating that as "not installed" sends people to reinstall
 *                  when they need to restart.
 */
type GateState = 'probing' | 'ok' | 'down' | 'stuck' | 'disconnected' | 'blocked';

const PROBE_TIMEOUT_MS = 5000;

/** `status`: what health answered when that was not good; null when there was no answer. */
async function probeBackend(): Promise<{ state: 'ok' | 'down' | 'stuck'; status: number | null }> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(`${API_BASE}/health`, { signal: controller.signal });
    // Any response means the process is alive and reachable — a non-OK status
    // is a sick backend, not a missing one.
    return res.ok ? { state: 'ok', status: null } : { state: 'stuck', status: res.status };
  } catch {
    // Timed out => the socket was accepted but nothing came back (hung).
    // Immediate failure => refused / DNS / blocked before any exchange.
    return { state: timedOut ? 'stuck' : 'down', status: null };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Render first, check in the background (Nat 2026-11-30: "it always shows this every time! not cool").
 * The gate used to hold every page behind "checking backend…" and swap the whole app for a full-page
 * error when /api/health took longer than 5s, so a busy moment (a restart, one heavy query) blanked
 * every page. Now:
 *   probing / ok  -> the app renders at once; each page shows its own loading state while data arrives
 *   stuck         -> the app stays; a slim banner says the server is busy or failing and re-checks every 5s
 *   refused       -> the server keeps the chosen space to itself: RefusedLanding says why, with the way back. When pages
 *                    are open already they stay, and a line above them says it (RefusedBanner)
 *   down          -> nothing answers at all (not running / wrong host): the full help page
 *   disconnected  -> the user chose to disconnect: the full page, no probing
 */
export function BackendGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<GateState>(
    isManuallyDisconnected() ? 'disconnected' : 'probing',
  );
  const [status, setStatus] = useState<number | null>(null);
  const [permission, setPermission] = useState<LocalNetworkState>('unknown');
  const refusal = useSpaceRefusal();
  const refused = refusal !== null && !refusal.late;

  const probe = useCallback(async () => {
    if (isManuallyDisconnected()) {
      setState('disconnected');
      return;
    }
    const { state: result, status: answered } = await probeBackend();
    // 'down' from an https page to a local host is usually the browser, not the backend: ask before blaming it
    if (result === 'down' && typeof window !== 'undefined' && needsLocalNetwork(activeHost, window.location.protocol)) {
      const p = await localNetworkPermission();
      setPermission(p);
      if (p === 'denied' || p === 'prompt') { setState('blocked'); return; }
    }
    setStatus(answered);
    setState(result);
  }, []);

  useEffect(() => {
    probe();
  }, [probe]);

  // While the server is busy, keep checking quietly; the banner leaves on the first answer.
  useEffect(() => {
    if (state !== 'stuck' || refused) return;
    const t = setInterval(probe, PROBE_TIMEOUT_MS);
    return () => clearInterval(t);
  }, [state, refused, probe]);

  if (state === 'disconnected') {
    return <DisconnectedLanding onConnect={() => { setManuallyDisconnected(false); setState('probing'); probe(); }} />;
  }
  if (refused) return <RefusedLanding refusal={refusal} />;
  if (state === 'blocked' && (permission === 'denied' || permission === 'prompt')) {
    return <BlockedLanding permission={permission} onRetry={() => { setState('probing'); probe(); }} onChangeHost={() => { void askHost(); }} />;
  }
  if (state === 'down') return <UnreachableLanding onRetry={() => { setState('probing'); probe(); }} state={state} />;

  return (
    <>
      {refusal ? <RefusedBanner refusal={refusal} /> : state === 'stuck' && <BusyBanner status={status} onRetry={probe} />}
      {children}
    </>
  );
}

function DisconnectedLanding({ onConnect }: { onConnect: () => void }) {
  const t = useT();
  // An in-app dialog, not the browser's prompt() (Nat 2026-11-30: "no alert").
  const handleChangeHost = () => { void askHost(); };

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="bg-bg-card border border-border rounded-2xl p-10 max-w-[560px] w-full text-center">
        <h1 className="text-2xl font-semibold text-text-primary mb-3">{t('gate.disconnected')}</h1>
        <p className="text-text-secondary mb-6">
          {t('gate.disconnectedBody')}
        </p>
        <p className="text-text-secondary text-xs mb-6">
          {t('gate.willReconnect')} <code className="text-accent">{hostLabel()}</code>
        </p>
        <div className="flex flex-wrap gap-3 justify-center">
          <button
            onClick={onConnect}
            className={UI.btnPrimary}
          >
            {t('host.connect')}
          </button>
          <button
            onClick={handleChangeHost}
            className={UI.btn}
          >
            {t('gate.changeHost')}
          </button>
        </div>
      </div>
    </div>
  );
}

function UnreachableLanding({
  onRetry,
  state,
}: {
  onRetry: () => void;
  state: 'down' | 'stuck';
}) {
  // An in-app dialog, not the browser's prompt() (Nat 2026-11-30: "no alert").
  const handleChangeHost = () => { void askHost(); };

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="bg-bg-card border border-border rounded-2xl p-10 max-w-[720px] w-full">
        <h1 className="text-3xl font-semibold text-text-primary mb-3">
          {state === 'stuck'
            ? 'ARRA Oracle 🔮 is not responding'
            : 'ARRA Oracle 🔮 needs a local MCP'}
        </h1>
        <p className="text-text-secondary mb-2">
          {state === 'stuck'
            ? `Something is listening on this host but did not answer within ${PROBE_TIMEOUT_MS / 1000}s. It is running — do not reinstall it. The server is single-threaded, so one long request (a big index or consolidation) blocks every other request until it finishes, and then everything answers at once. Wait and hit Retry first; only restart if it stays silent.`
            : 'This studio is a thin client. Run the backend locally first:'}
        </p>
        <p className="text-text-secondary text-xs mb-6">
          Current host: <code className="text-accent">{hostLabel()}</code>
        </p>

        {state === 'stuck' ? (
          <div className="space-y-4 mb-8">
            <InstallCard
              label="1. See what it is busy with (a slow request will show its ms when it finally returns)"
              command="pm2 logs arra-oracle --lines 40"
            />
            <InstallCard
              label="2. Confirm it is alive — a spinning process sits at ~100% CPU in state R"
              command="ps -o pid,stat,%cpu,etime -p $(lsof -tiTCP:47778 -sTCP:LISTEN)"
            />
            <InstallCard
              label="3. Last resort — this aborts whatever it was working on"
              command="pm2 restart arra-oracle"
            />
          </div>
        ) : (
          <div className="space-y-4 mb-8">
            {/* Installed straight from GitHub: these packages are not published
                to npm, so a bare `bunx <name>` 404s. `#alpha` is deliberate —
                main lags the active branch by a long way. */}
            <InstallCard
              label="1. Backend (MCP server)"
              command="bunx --bun github:Soul-Brews-Studio/arra-oracle-v3#alpha"
            />
            <InstallCard
              label="2. CLI"
              command="bunx --bun -p github:Soul-Brews-Studio/arra-oracle-v3#alpha arra"
            />
          </div>
        )}

        {state === 'down' && (
          <p className="text-text-muted text-xs mb-6 leading-relaxed">
            A browser cannot tell “nothing is running” apart from “the request was
            blocked before it left the page”. If the backend <em>is</em> up (check with{' '}
            <code className="text-accent">curl {hostLabel().replace(' (default)', '')}/api/v1/health</code>), the
            browser stopped it. Two usual causes: an ad or privacy blocker (DevTools shows{' '}
            <code className="text-accent">ERR_BLOCKED_BY_CLIENT</code>; uBlock Origin’s “Block Outsider Intrusion
            into LAN” list blocks this page from <code className="text-accent">127.0.0.1</code>), so turn it off for
            this site; or Chrome’s <strong>Local network access</strong> for this site, under Site settings. Or open
            the Studio from the backend itself: <code className="text-accent">{hostLabel().replace(' (default)', '')}</code>.
          </p>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            onClick={onRetry}
            className={UI.btnPrimary}
          >
            Retry
          </button>
          <button
            onClick={handleChangeHost}
            className={UI.btn}
          >
            Change host
          </button>
        </div>
      </div>
    </div>
  );
}

function InstallCard({ label, command }: { label: string; command: string }) {
  return (
    <div className="border border-border rounded-xl p-4 bg-bg-elevated">
      <div className="text-text-secondary text-xs mb-2">{label}</div>
      <pre className="text-sm text-text-primary font-mono overflow-x-auto">{command}</pre>
    </div>
  );
}
