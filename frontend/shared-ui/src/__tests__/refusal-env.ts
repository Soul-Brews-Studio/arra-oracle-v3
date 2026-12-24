/**
 * A Studio page served by arra itself, for the tests of what it hears about the chosen space. `server.answer` is what the server says
 * next; `ask` sends one request through the wrapped fetch, and `sent` counts what left the page. A refusal is kept for the life of a page,
 * so each test file is one page. `kept` is the storage all tabs share: a test writes there for another tab. A test of a hosted Studio
 * names the page's origin in `globalThis.refusalPage` before it loads this file, and one that needs something in the storage from the start
 * puts it in `globalThis.refusalKept`.
 */
const g = globalThis as Record<string, unknown>;
const SERVER = 'http://localhost:47778';
const PAGE = (g.refusalPage as string | undefined) ?? SERVER;
export const kept = new Map<string, string>(g.refusalKept as Array<[string, string]> | undefined);
/** Where the chosen space and its token are kept for the server. */
export const TENANT = `arra-tenant@${SERVER}`, TOKEN = `arra-tenant-token@${SERVER}`;
g.localStorage = {
  get length() { return kept.size; }, key: (i: number) => [...kept.keys()][i] ?? null,
  getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); },
};

export const server: { answer: () => Response | Promise<Response> } = { answer: () => Response.json({ success: true }) };
export const refuse = (error: string, status = 400) => () => Response.json({ success: false, error }, { status });
export const sent: Array<{ tenant: string | null; token: string | null }> = [];
g.window = {
  location: { origin: PAGE, href: `${PAGE}/`, protocol: new URL(PAGE).protocol, hostname: new URL(PAGE).hostname, port: new URL(PAGE).port, search: '' },
  addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true,
  fetch: async (_input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    sent.push({ tenant: headers.get('X-Oracle-Tenant'), token: headers.get('X-Oracle-Tenant-Token') });
    return server.answer();
  },
};

export const space = await import('../space');
export const { spaceRefusal } = await import('../space-refusal');
export const ask = (url: string, init?: RequestInit): Promise<Response> => (g.window as { fetch: typeof fetch }).fetch(url, init);
