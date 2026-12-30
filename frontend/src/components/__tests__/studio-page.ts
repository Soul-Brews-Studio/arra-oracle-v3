/**
 * A browser page with Studio in it, served by arra itself, for tests of what the page hears from its server. Import it FIRST, then mode-kit and
 * dom-kit: shared-ui wraps the page's fetch while it loads. `server.answer` is the server, by path (without the /v1) and headers. A refusal is kept
 * for the life of a page, so each test file is one page.
 */
const PAGE = 'http://localhost:47778';
/** `stand` is what "Load it again" leaves this tab for its next load: the server, what is shown of the space, and the space. */
export const tab = { reloads: 0, stand: null as string | null };
export const server: { answer: (path: string, headers: Headers) => Response } = { answer: () => Response.json({}) };
const g = globalThis as Record<string, any>;
const nothing = () => {};
g.window = {
  location: { origin: PAGE, href: `${PAGE}/`, protocol: 'http:', host: 'localhost:47778', hostname: 'localhost', port: '47778', search: '', reload: () => { tab.reloads += 1; } },
  addEventListener: nothing, removeEventListener: nothing, dispatchEvent: () => true,
  fetch: async (input: string, init?: RequestInit) => server.answer(new URL(input, PAGE).pathname.replace('/api/v1/', '/api/'), new Headers(init?.headers)),
};
g.sessionStorage = { getItem: () => tab.stand, setItem: (_: string, value: string) => { tab.stand = value; }, removeItem: () => { tab.stand = null; } };
g.fetch = (input: string, init?: RequestInit) => g.window.fetch(input, init); // the page's fetch, as shared-ui wrapped it
