/**
 * The chosen space (#3110): which notes Studio pages show — "all", "self" (this machine), or "hub:<name>".
 * Kept in localStorage so every page and every app in the bundle agrees; changes are broadcast.
 */
import { apiUrl } from './host';

const KEY = 'arra-space';
const EVENT = 'arra-space-change';

export function getSpace(): string {
  try { return localStorage.getItem(KEY) || 'all'; } catch { return 'all'; }
}

export function setSpace(space: string): void {
  try { space === 'all' ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, space); } catch { /* private mode */ }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: space }));
}

export function onSpaceChange(fn: (space: string) => void): () => void {
  const h = () => fn(getSpace());
  window.addEventListener(EVENT, h);
  window.addEventListener('storage', h);
  return () => { window.removeEventListener(EVENT, h); window.removeEventListener('storage', h); };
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
const TENANT_KEY = 'arra-tenant';
/**
 * "Everything" (#3299): the tenant is the all-spaces marker. It rides only on the reads the server answers across every
 * tenant (GET /api/search, /api/list, /api/doc/<id>, /api/traces, /api/traces/<id>); every other page reads this machine's own space, as it always did. The server
 * refuses the marker anywhere else, and on writes. A trace's chain, linked-chain, distill and link stay one space: the
 * page names the trace's own space in X-Oracle-Tenant, and that header is kept.
 */
export const ALL_SPACES = '*';
const ALL_SPACES_READ = /\/api\/(v1\/)?((search|list|traces|audit)|doc\/[^/]+|traces\/[^/]+)$/;

export function getTenant(): string {
  try { return localStorage.getItem(TENANT_KEY) || ''; } catch { return ''; }
}

export function setTenant(tenant: string): void {
  try { tenant ? localStorage.setItem(TENANT_KEY, tenant) : localStorage.removeItem(TENANT_KEY); } catch { /* private mode */ }
}

/**
 * The tenant token (X-Oracle-Tenant-Token) for a server that protects a space with ORACLE_TENANT_TOKENS. Where the
 * default tenant has one, the server asks it of every request with no tenant too (#3316), so it rides on every /api
 * request whenever it is set, with or without a tenant.
 */
const TENANT_TOKEN_KEY = 'arra-tenant-token';

export function getTenantToken(): string {
  try { return localStorage.getItem(TENANT_TOKEN_KEY) || ''; } catch { return ''; }
}

export function setTenantToken(token: string): void {
  try { token ? localStorage.setItem(TENANT_TOKEN_KEY, token) : localStorage.removeItem(TENANT_TOKEN_KEY); } catch { /* private mode */ }
}

/**
 * A URL on the arra server's own /api: the page's origin (Studio served by arra, a relative URL) or the configured API
 * host (apiUrl). The tenant token is a secret: a third-party .../api/ URL never gets it, nor the tenant name.
 */
function toArraApi(url: string): boolean {
  const relative = !/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(url);
  let target: URL;
  try { target = new URL(url, 'http://same.origin'); } catch { return false; }
  if (!target.pathname.startsWith('/api/')) return false;
  if (relative || target.origin === window.location?.origin) return true;
  try { return target.origin === new URL(apiUrl('/')).origin; } catch { return false; }
}

/** Wrap fetch once so every request to arra's /api carries the tenant header and token (pages need no change). */
export function installTenantFetch(): void {
  if (typeof window === 'undefined' || (window as { __arraTenantFetch?: boolean }).__arraTenantFetch) return;
  (window as { __arraTenantFetch?: boolean }).__arraTenantFetch = true;
  const original = window.fetch.bind(window);
  const wrapped = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!toArraApi(url)) return original(input, init);
    const token = getTenantToken();
    let tenant = getTenant();
    if (/\/api\/(v1\/)?(tenants|arra\/spaces)/.test(url)) tenant = '';
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    if (tenant === ALL_SPACES && (method !== 'GET' || !ALL_SPACES_READ.test(new URL(url, 'http://x').pathname))) tenant = '';
    if (!tenant && !token) return original(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    if (headers.has('X-Oracle-Tenant')) { // a page that names its own space keeps it, and still carries the token (#3388)
      if (token && !headers.has('X-Oracle-Tenant-Token')) headers.set('X-Oracle-Tenant-Token', token);
      return original(input, { ...init, headers });
    }
    if (tenant) headers.set('X-Oracle-Tenant', tenant);
    if (token) headers.set('X-Oracle-Tenant-Token', token);
    return original(input, { ...init, headers });
  };
  window.fetch = Object.assign(wrapped, original) as typeof fetch;
}

installTenantFetch();
