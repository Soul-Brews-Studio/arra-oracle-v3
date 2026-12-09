/**
 * MCP door to the Studio header menu (Nat 2026-12-07: "make mcp to config the menu"): oracle_menu reads it,
 * oracle_menu_set saves or resets it. Thin callers, like ./arra.ts: in HTTP-proxy mode the MCP server forwards them
 * through mcp-rest-map to /api/menu/nav; embedded, the handler sends the same request to the same routes in-process.
 * Either way the rules that run are the route's (src/menu/studio-nav.ts), and the header shows the change on its next
 * page load.
 */
import type { ToolResponse } from './types.ts';

type Handle = { handle(request: Request): Promise<Response> };
let routes: Handle | null = null;

async function menuApi(): Promise<Handle> {
  if (!routes) {
    const [{ Elysia }, get, set] = await Promise.all([
      import('elysia'),
      import('../routes/menu/nav-get.ts'),
      import('../routes/menu/nav-set.ts'),
    ]);
    routes = new Elysia().use(get.default).use(set.default);
  }
  return routes;
}

async function callNavRoute(method: 'GET' | 'POST', body?: unknown): Promise<ToolResponse> {
  const api = await menuApi();
  const res = await api.handle(new Request('http://arra.local/api/menu/nav', {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
  const text = await res.text();
  return { content: [{ type: 'text', text }], ...(res.ok ? {} : { isError: true }) };
}

export const menuToolDef = {
  name: 'oracle_menu',
  description: 'The Studio header menu: sections in the top bar, each with its tabs ({ label, path, also? }; `also` = other paths that light the same tab). Returns { sections, source: "default" | "custom", updatedAt, outline, chrome }; chrome = { layout: "sidebar" | "header", source: "set" | "default", updatedAt } says where the Studio draws the menu. Change either with oracle_menu_set. Same as GET /api/menu/nav.',
  inputSchema: { type: 'object', properties: {} },
};

export async function handleMenu(): Promise<ToolResponse> {
  return callNavRoute('GET');
}

const tabSchema = {
  type: 'object',
  properties: {
    label: { type: 'string', description: '1-40 characters' },
    path: { type: 'string', description: 'Studio page, starts with one / (e.g. /traces, /forum)' },
    also: { type: 'array', items: { type: 'string' }, description: 'other paths that light this tab (e.g. /doc for Search)' },
  },
  required: ['label', 'path'],
};

export const menuSetToolDef = {
  name: 'oracle_menu_set',
  description: 'Save the whole Studio header menu, or reset it. Read the current one with oracle_menu, change it (rename, reorder, move a tab to another section, add or remove tabs and sections), and send ALL sections back. reset=true goes back to the default menu. layout="sidebar" | "header" moves the menu to the left sidebar or the top bar; send it alone to move the menu without changing it (open Studio pages switch on their next load or focus; a browser that picks again in Settings later keeps its own pick). Rules: 1-12 sections, 1-20 tabs each, key = lowercase letters, digits or - and unique, labels 1-40 characters, paths start with one /. A menu that breaks a rule is refused and nothing is saved. Same as POST /api/menu/nav.',
  inputSchema: {
    type: 'object',
    properties: {
      sections: {
        type: 'array',
        description: 'the whole menu, in order',
        items: {
          type: 'object',
          properties: {
            key: { type: 'string', description: 'stable id, e.g. "search"' },
            label: { type: 'string', description: 'shown in the top bar' },
            tabs: { type: 'array', items: tabSchema, description: 'shown in the tray under the bar, in order' },
          },
          required: ['key', 'label', 'tabs'],
        },
      },
      reset: { type: 'boolean', description: 'true: back to the default menu (sections is ignored)' },
      layout: { type: 'string', enum: ['sidebar', 'header'], description: 'where the Studio draws the menu: the left sidebar or the top bar' },
    },
  },
};

export async function handleMenuSet(input: unknown): Promise<ToolResponse> {
  return callNavRoute('POST', input ?? {});
}
