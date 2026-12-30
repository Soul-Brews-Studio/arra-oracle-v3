/**
 * Host resolution — ported from oracle-studio / maw-ui (local.drizzle.studio pattern).
 *
 *   ?host=localhost:47778           → asks for http://localhost:47778
 *   ?host=http://oracle-world:47778 → explicit
 *   ?host=https://mba.wg:47778      → TLS
 *
 * A link only ASKS: Studio shows the address and goes on talking to the server it had until the person clicks yes
 * (components/HostQuestion.tsx). Only an address with that yes is used. No confirmed host → DEFAULT_HOST.
 *
 * Unified across studio + vector + canvas apps.
 */

import { homeOrigin, selfServedOrigin, serverOrigin } from './origins';
import { answered, chosenServer, chooseServer, serverToAsk, takeBack } from './server-keys';
import { safeStorage } from './storage';

export { homeOrigin, hostOrigin, selfServedOrigin, serverOrigin } from './origins';
export { noticeSeen, removedValues, storageRefused } from './server-keys';

const RECENT_KEY = 'arra-server-recent';
const RECENT_LIMIT = 8;
let linkRefused = false;
const inBrowser = typeof window !== 'undefined';
const linkedHost = inBrowser ? takeLinkedHost() : null;
const chosen = chosenServer();

/** `?host=` leaves the address bar at once, so a reload or a copied URL does not ask again. */
function takeLinkedHost(): string | null {
  if (!new URLSearchParams(window.location.search).has('host')) return null;
  const url = new URL(window.location.href);
  const linked = serverOrigin(url.searchParams.get('host'));
  linkRefused = !linked && !!url.searchParams.get('host')?.trim();
  url.searchParams.delete('host');
  window.history?.replaceState?.(window.history.state, '', url.toString());
  return linked;
}
/** A link named something that cannot be an arra server. */
export const wasLinkRefused = (): boolean => linkRefused;

const hostParam = chosen ?? homeOrigin;
/** The origin of the server Studio talks to now. */
export const activeOrigin: string = hostParam;
export const isRemote = chosen !== null;
export const isDefault = chosen === null;
export const activeHost: string = hostParam;

// An address that is not confirmed waits here for a click.
let waiting: string[] = [linkedHost, serverToAsk()].filter((host, i, all): host is string => !!host && host !== activeOrigin && all.indexOf(host) === i);
/** The address to ask about, or null. */
export const askedHost = (): string | null => waiting[0] ?? null;

/**
 * The person's answer. Yes: that server from now on, after a reload; false when this browser could not keep the choice, and
 * then nothing changed. No: nothing changes, and the address is forgotten.
 */
export function answerHost(yes: boolean): boolean {
  const host = waiting[0];
  if (!host) return true;
  if (yes) {
    if (!(host === homeOrigin ? clearStoredHost() : setStoredHost(host))) return false;
    answered(host);
    setManuallyDisconnected(false);
    window.location.reload();
    return true;
  }
  waiting = waiting.slice(1);
  takeBack();
  answered(host);
  return true;
}

/**
 * May a plugin page's script come from this server and run inside Studio? The page's own server always, and
 * what the serving arra lists in ARRA_PLUGIN_SCRIPT_ORIGINS (src/middleware/page-policy.ts tells the page,
 * and the browser enforces the same list). A Studio that no arra serves (the hosted one, the dev server) takes them from
 * this computer. A yes to another server is a yes to its data, not to its script.
 */
export function mayRunScriptFrom(origin: string): boolean {
  if (!inBrowser) return false;
  if (origin === window.location.origin) return true;
  const listed = typeof document === 'undefined' ? '' : document.querySelector<HTMLMetaElement>('meta[name="arra-script-origins"]')?.content ?? '';
  if (listed.split(' ').includes(origin)) return true;
  return !selfServedOrigin() && ['localhost', '127.0.0.1'].includes(new URL(origin).hostname);
}

/** The server the person chose, or null for the home server. */
export const getStoredHost = (): string | null => chosenServer();

/** Only for an address the person typed or said yes to. False when it is no server address, or this browser could not keep it. */
export function setStoredHost(host: string): boolean {
  const origin = serverOrigin(host);
  if (!origin || !chooseServer(origin)) return false;
  addRecentHost(origin);
  return true;
}

export const clearStoredHost = (): boolean => chooseServer(null);

// Manually-disconnected flag — distinct from "which host is stored". Set by
// clicking Disconnect in HostPicker; cleared by explicitly reconnecting (the
// gate's Connect action). While set, BackendGate must not probe ANY backend
// (not even the default) — the whole point is "stop trying until I say so".
const DISCONNECT_KEY = 'oracle-studio-disconnected';

export function isManuallyDisconnected(): boolean {
  return safeStorage.getItem(DISCONNECT_KEY) === '1';
}

export function setManuallyDisconnected(disconnected: boolean): void {
  if (disconnected) safeStorage.setItem(DISCONNECT_KEY, '1');
  else safeStorage.removeItem(DISCONNECT_KEY);
}

/** Suggestions only: an entry here is never used by itself. */
export function getRecentHosts(): string[] {
  try {
    const list: unknown = JSON.parse(safeStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(list) ? list.filter((h): h is string => typeof h === 'string') : [];
  } catch {
    return [];
  }
}

function addRecentHost(host: string): void {
  const recent = getRecentHosts().filter((h) => h !== host);
  recent.unshift(host);
  safeStorage.setItem(RECENT_KEY, JSON.stringify(recent.slice(0, RECENT_LIMIT)));
}

function resolveHost(): { httpProto: string; wsProto: string; host: string } {
  const { protocol, host } = new URL(hostParam);
  return { httpProto: protocol, wsProto: protocol === 'https:' ? 'wss:' : 'ws:', host };
}

/** Build a full URL for fetch(). Accepts an `/api/...` path and prepends the configured host. */
export function apiUrl(path: string): string {
  const r = resolveHost();
  return `${r.httpProto}//${r.host}${path}`;
}

/** WebSocket URL builder. */
export function wsUrl(path: string): string {
  const r = resolveHost();
  return `${r.wsProto}//${r.host}${path}`;
}

/** Human-readable host label for UI (`localhost:47778 (default)` or `mba.wg:47778`). */
export function hostLabel(): string {
  const r = resolveHost();
  return isDefault ? `${r.host} (default)` : r.host;
}

/** True when the current page is served from a vector.* hostname. */
export function isVectorHost(): boolean {
  return typeof window !== 'undefined' && window.location.hostname.includes('vector.');
}

/** True when the current page is served from the studio bundle's prod hosts (studio.* or local.*). */
export function isStudioHost(): boolean {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname;
  return h.startsWith('studio.') || h.startsWith('local.');
}

/** True when the current page is served from a canvas.* hostname. */
export function isCanvasHost(): boolean {
  return typeof window !== 'undefined' && window.location.hostname.includes('canvas.');
}
