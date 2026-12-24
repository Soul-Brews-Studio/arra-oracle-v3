/**
 * The chosen space (#3110): which notes Studio pages show — "all", "self" (this machine), or "hub:<name>".
 * Kept in localStorage: every page and every app in the bundle begins there. A page that is open stays where it began, or where it went itself.
 */
import { activeOrigin, homeOrigin, selfServedOrigin } from './host';
import { serverValue, setServerValue, SPACE, storageRefused, TENANT, TOKEN } from './server-keys';
import { hearAnswerOf } from './space-refusal';
import { nextLoad } from './storage';

const EVENT = 'arra-space-change';
const STAND = 'arra-stand';

/**
 * The space, the tenant and above all the tenant token belong to the server they were chosen for (server-keys.ts): a request
 * to another one never carries them, also when the person said yes to that server.
 */
const saved = (name: string, server = activeOrigin): string => serverValue(name, server);
const save = (name: string, value: string): void => setServerValue(name, activeOrigin, value);

/**
 * Where this page stands. All tabs share the kept choice, and what another tab chooses counts here from the next load on. So everything an
 * open page shows, asks for and writes belongs to one space, and a note goes to the space it was typed in.
 */
const here = left() ?? { space: saved(SPACE), tenant: saved(TENANT) };

/** Where loadAgain left this tab. Nothing when another tab has chosen another server since: a space belongs to its server. */
function left(): { space: string; tenant: string } | undefined {
  const words = nextLoad.take(STAND)?.split('\n');
  return words?.[0] === activeOrigin ? { space: words[1]!, tenant: words[2]! } : undefined;
}

export function getSpace(): string {
  return here.space || 'all';
}

export function setSpace(space: string): void {
  save(SPACE, space === 'all' ? '' : space);
  here.space = saved(SPACE);
  window.dispatchEvent(new CustomEvent(EVENT, { detail: space }));
}

export function onSpaceChange(fn: (space: string) => void): () => void {
  const h = () => fn(getSpace());
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}

/** Loads this page again in the space where it stands, also when another tab has chosen another one since. It is no choice: the other tabs
 *  and the next new one begin where the person went last. */
export function loadAgain(): void {
  if (!storageRefused()) nextLoad.leave(STAND, [activeOrigin, here.space, here.tenant].join('\n')); // else this page could not tell where it stands
  window.location.reload();
}

/** `&space=...` for search/list calls, or '' for all. */
export function spaceParam(): string {
  const s = getSpace();
  return s === 'all' ? '' : `&space=${encodeURIComponent(s)}`;
}

/**
 * Tenant (#3110): one arra holding several oracles' memories (neo, nexus, mother, pulse...).
 * The chosen tenant rides on every API request as X-Oracle-Tenant; picking a space clears it.
 */
/**
 * "Everything" (#3299): the tenant is the all-spaces marker. It rides only on the reads the server answers across every
 * tenant (GET /api/search, /api/list, /api/doc/<id>, /api/traces, /api/traces/<id>); every other page reads this machine's own space, as it always did. The server
 * refuses the marker anywhere else, and on writes. A trace's chain, linked-chain, distill and link stay one space: the
 * page names the trace's own space in X-Oracle-Tenant, and that header is kept.
 */
export const ALL_SPACES = '*';
const ALL_SPACES_READ = /\/api\/(v1\/)?((search|list|traces|audit)|doc\/[^/]+|traces\/[^/]+)$/;

export function getTenant(): string {
  return here.tenant;
}

export function setTenant(tenant: string): void {
  save(TENANT, tenant);
  here.tenant = saved(TENANT);
}

/**
 * The tenant token (X-Oracle-Tenant-Token) for a server that protects a space with ORACLE_TENANT_TOKENS. Where the
 * default tenant has one, the server asks it of every request with no tenant too (#3316), so it rides on every /api
 * request whenever it is set, with or without a tenant.
 */

export function getTenantToken(server = activeOrigin): string {
  const token = saved(TOKEN, server);
  return canSendToken(token) ? token : '';
}

/** Can a header carry it? With a sign outside Latin-1, often an invisible one that came with a copy, every request would fail before it leaves. */
export function canSendToken(token: string): boolean {
  try { new Headers().set('X-Oracle-Tenant-Token', token); return true; } catch { return false; }
}

export function setTenantToken(token: string): void {
  save(TOKEN, token);
}

/**
 * The URL the browser will really fetch and the server it reaches, or null when that is not an arra server's /api: the server
 * Studio talks to, the one that serves the page, or a dev server on this computer, which hands /api on to the home server. The tenant token is a secret, so the answer comes from the
 * resolved origin only, never from how the string looks: a third-party URL never gets the token, nor the tenant name.
 * A URL that cannot be resolved, or a page with no http(s) origin, gets neither.
 */
function arraApiTarget(url: string): { url: URL; server: string } | null {
  const page = typeof window === 'undefined' ? undefined : window.location;
  const doc = typeof document === 'undefined' ? '' : document.baseURI;
  const base = /^https?:/i.test(doc ?? '') ? doc : page?.href;
  if (!base || !page) return null;
  let target: URL;
  try { target = new URL(url, base); } catch { return null; }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return null;
  if (target.origin === 'null' || !target.pathname.startsWith('/api/')) return null;
  if (target.origin === activeOrigin || target.origin === homeOrigin) return { url: target, server: target.origin };
  const devServer = target.origin === page.origin && !selfServedOrigin() && ['localhost', '127.0.0.1'].includes(page.hostname);
  return devServer ? { url: target, server: homeOrigin } : null;
}

/** This server's own reads that every visit begins with: what they say of a space is said of the one this page stands in (hearAnswerOf). Not so
 *  elsewhere: a plugin's path can hand on another server's answer, and a form can name a space itself. */
export const SAYS_SPACE = /^\/api\/(v1\/)?(health|settings|auth\/status|menu\/(nav|layout)|stats|list|search)\/?$/;
const HEALTH = /\/health\/?$/;

/** Says that Studio's own code asks, plugin pages with a plain fetch included; a picture or a link in a note cannot say it (src/connect/cross-site.ts).
 *  Only to the page's own origin, the one place where a login counts: elsewhere it would cost every read a preflight. */
const STUDIO_FETCH = ['X-Requested-With', 'arra-studio'] as const;

/** Wrap fetch once so every request to arra's /api carries the tenant header and token (pages need no change). */
export function installTenantFetch(): void {
  if (typeof window === 'undefined' || (window as { __arraTenantFetch?: boolean }).__arraTenantFetch) return;
  (window as { __arraTenantFetch?: boolean }).__arraTenantFetch = true;
  const original = window.fetch.bind(window);
  const wrapped = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const own = arraApiTarget(url);
    if (!own) return original(input, init);
    const { url: target, server } = own;
    const token = getTenantToken(server);
    let tenant = server === activeOrigin ? here.tenant : saved(TENANT, server);
    if (/^\/api\/(v1\/)?(tenants|arra\/spaces)/.test(target.pathname)) tenant = '';
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    if (tenant === ALL_SPACES && (method !== 'GET' || !ALL_SPACES_READ.test(target.pathname))) tenant = '';
    const ownPage = target.origin === window.location.origin;
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    const named = headers.has('X-Oracle-Tenant'); // a page that names its own space keeps it, and still carries the token (#3388)
    const says = server === activeOrigin && !named && method === 'GET' && SAYS_SPACE.test(target.pathname);
    const heard = says ? hearAnswerOf(tenant, !tenant && HEALTH.test(target.pathname)) : (answer: Response) => answer;
    if (!tenant && !token && !ownPage) return original(input, init).then(heard);
    if (ownPage) headers.set(...STUDIO_FETCH);
    if (tenant && !named) headers.set('X-Oracle-Tenant', tenant);
    if (token && !(named && headers.has('X-Oracle-Tenant-Token'))) headers.set('X-Oracle-Tenant-Token', token);
    return original(input, { ...init, headers }).then(heard);
  };
  window.fetch = Object.assign(wrapped, original) as typeof fetch;
}

installTenantFetch();
