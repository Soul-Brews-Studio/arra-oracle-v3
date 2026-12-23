import { STUDIO_FETCH } from '../../../../src/connect/cross-site.ts';
/**
 * A page for the tenant-fetch tests: the hosted Studio (a public origin) whose API is the local server (host.ts
 * default). `ask` sends one request through the wrapped fetch and returns the space name and token it left with.
 */
export const PAGE = 'https://studio.buildwithoracle.com';
export const API = 'http://localhost:47778';

const sent: Array<{ tenant: string | null; token: string | null }> = [];
/** What the last request said of itself (STUDIO_FETCH): only the page's own server is told. */
export const last: { mark: string | null } = { mark: null };
const data = new Map<string, string>();
const g = globalThis as Record<string, unknown>;
g.localStorage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } };

export function pageAt(href: string): void {
  const u = new URL(href);
  (g.window as { location: unknown }).location = { origin: u.origin, hostname: u.hostname, port: u.port, protocol: u.protocol, search: u.search, href: u.href };
}

g.window = {
  location: null,
  fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
    const h = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    last.mark = h.get(STUDIO_FETCH.name);
    sent.push({ tenant: h.get('X-Oracle-Tenant'), token: h.get('X-Oracle-Tenant-Token') });
    return Response.json({});
  },
};
pageAt(`${PAGE}/`);

export const space = await import('../space');

export async function ask(input: RequestInfo | URL, init?: RequestInit) {
  sent.length = 0;
  await (g.window as { fetch: typeof fetch }).fetch(input, init);
  return sent[0]!;
}

export const NOTHING = { tenant: null, token: null };
export const BOTH = { tenant: 'cedar', token: 'space-token' };
export function signIn(): void { space.setTenant('cedar'); space.setTenantToken('space-token'); }
