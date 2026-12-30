import { useEffect, useRef, useState } from 'react';
import { useBackendStatus, type BackendStatus } from './BackendChip';
import { activeHost, activeOrigin, clearStoredHost, hostLabel, isDefault, serverOrigin, setManuallyDisconnected, setStoredHost } from '../../host';
import { localStore, idbStore } from '../../cache';
import { askText } from '../AppDialog';
import { UI } from '../../ui-classes';
import { t, useT } from '../../i18n';
import { openByNameUrl, tailnetUrl, useMachine, type Machine } from '../../machine';

/** Ask for a new Oracle host in an in-app dialog (no browser prompt). Returns false on Cancel. Empty = default. */
export async function askHost(): Promise<boolean> {
  const ask = (body: string, value: string) => askText({
    title: t('host.changeTitle'),
    body,
    value,
    placeholder: 'localhost:47778',
    examples: ['localhost:47778', 'http://<machine>.<tailnet>.ts.net:47778', 'https://oracle.example.com'],
    confirm: t('host.connect'),
  });
  let next = await ask(t('host.changeBody'), isDefault ? '' : activeOrigin);
  for (;;) {
    if (next === null) return false;
    if (next && !serverOrigin(next)) next = await ask(t('host.refusedBody'), next);
    else if (next ? setStoredHost(next) : clearStoredHost()) break;
    else next = await ask(t('host.notSaved'), next);
  }
  setManuallyDisconnected(false); // picking a host is an explicit connect intent
  window.location.reload();
  return true;
}

/**
 * ONE chip for the connection (Nat 2026-12-21: the host chip, a red Disconnect button and a "live" pill side by side said the
 * same thing three times). The chip: a status dot (green live, amber checking, red unreachable) and the machine name. Click
 * opens a small menu: the address, "Open by name", "Change host", and Disconnect.
 *
 * HostPicker only renders while BackendGate has let the app through, so Disconnect always applies: it sets the
 * manually-disconnected flag so BackendGate stops probing ANY backend until the user hits Connect in the gate screen, resets
 * the host to default and clears the shared-ui cache (host-agnostic keys would serve stale data after a reconnect).
 */
export function HostPicker({ ping, up = false }: { ping?: () => Promise<boolean>; up?: boolean } = {}) {
  const status = useBackendStatus(ping);
  return <HostPickerView up={up} machine={useMachine()} status={ping ? status : undefined} pageHostname={typeof window === 'undefined' ? '' : window.location.hostname} />;
}

/** The text on the chip: the machine name when the server gives one, else the address. */
export function HostChipLabel({ machine, label }: { machine: Machine | null; label: string }) {
  return <span className="max-w-[180px] truncate font-semibold">{machine ? machine.name : label}</span>;
}

const DOT: Record<BackendStatus, string> = { live: 'bg-emerald-400 shadow-[0_0_8px_#34d399]', checking: 'bg-amber-400', demo: 'bg-red-400' };

/** The same chip with its inputs given: the connected machine (null = server too old to say), the backend status, and the page hostname. */
/** `up`: the menu opens upward from the chip's left edge (the sidebar footer sits at the bottom left of the screen). */
export function HostPickerView({ machine, pageHostname, status, open: openAtStart = false, up = false }: { machine: Machine | null; pageHostname: string; status?: BackendStatus; open?: boolean; up?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(openAtStart);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const byName = openByNameUrl(machine, activeHost, pageHostname);
  const tailnet = tailnetUrl(machine, activeHost);
  const state = status === 'live' ? t('backend.live') : status === 'checking' ? t('backend.checking') : status === 'demo' ? t('backend.offline') : '';
  const onDisconnect = async () => {
    clearStoredHost();
    setManuallyDisconnected(true);
    await Promise.allSettled([localStore.clear(), idbStore.clear()]);
    window.location.reload();
  };
  const dot = status ? DOT[status] : isDefault ? 'bg-text-muted' : 'bg-accent animate-pulse';
  return (
    <div ref={root} className="relative" data-host-chip>
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        title={[machine?.name ?? hostLabel(), state].filter(Boolean).join(' · ')}
        className={`${UI.btn} gap-2 ${isDefault ? '' : 'border-accent/40 bg-accent/10 text-accent hover:bg-accent/20'}`}>
        <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />
        <HostChipLabel machine={machine} label={hostLabel()} />
        {state && <span className="sr-only">{state}</span>}
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className={`shrink-0 opacity-60 transition-transform ${open ? 'rotate-180' : ''}`}><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
      </button>
      {open && (
        <div role="menu" className={`absolute ${up ? 'left-0 bottom-[calc(100%+6px)]' : 'right-0 top-[calc(100%+6px)]'} z-[60] w-[min(300px,calc(100vw-24px))] rounded-lg border border-border bg-bg-card p-2 font-sans text-[13px] shadow-[0_12px_32px_rgba(0,0,0,0.45)]`}>
          <div className="flex items-center gap-2 px-2 py-1.5">
            <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />
            <span className="font-semibold text-text-primary">{machine?.name ?? hostLabel()}</span>
            {state && <span className="ml-auto text-[11px] text-text-secondary">{state}</span>}
          </div>
          <div className="break-all px-2 pb-2 font-mono text-[11px] text-text-secondary">{tailnet ?? hostLabel()}</div>
          {byName && <a role="menuitem" href={byName} title={t('host.openByNameTitle', { url: byName })} className="block rounded-md px-2 py-1.5 text-accent hover:bg-white/[0.05]">{t('host.openByName')}</a>}
          <button role="menuitem" type="button" onClick={() => { setOpen(false); void askHost(); }} className="block w-full rounded-md px-2 py-1.5 text-left text-text-primary hover:bg-white/[0.05]">{t('host.changeTitle')}</button>
          <button role="menuitem" type="button" onClick={onDisconnect} title={t('host.disconnectHint')} className="mt-1 block w-full rounded-md px-2 py-1.5 text-left text-danger-ink hover:bg-red-400/10">{t('host.disconnect')}</button>
        </div>
      )}
    </div>
  );
}
