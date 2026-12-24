/**
 * Shared by the plugin dependency tests (#3164): the real English catalog, a plugin and an Available row in the
 * server's shapes, a fetch stand-in that records what the Studio sent, and a render inside a router. bun has no DOM, so
 * pages are drawn with the server renderer and read as markup.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { registerCatalog, setLocale, t } from '@ui-oracle/shared-ui';
import en from '../../locales/en.json';
import type { AvailablePlugin } from '../available';
import { loadCatalog, type CatalogPlugin } from '../catalog';

registerCatalog('en', en as Record<string, string>);
setLocale('en');
export { t };

/** A catalog entry as GET /api/plugins/catalog sends it (src/catalog/types.ts): installed, on, needing and needed by nothing. */
export const plugin = (name: string, over: Partial<CatalogPlugin> = {}): CatalogPlugin => ({
  name, what: `the ${name} plugin`, tier: 'extra', children: [], dependents: [], pageChains: [], config: {}, source: 'installed',
  enabled: true, surfaces: [], provides: [], restartToApply: false, ...over,
});

/** A row of GET /api/plugins/available (src/catalog/available.ts). */
export const available = (name: string, over: Partial<AvailablePlugin> = {}): AvailablePlugin => ({
  name, repo: `example/${name}`, provides: [], description: `the ${name} plugin`, installed: false, source: `example/${name}`, index: 'default', ...over,
});

export interface Call { method: string; path: string; body?: unknown }
export interface Reply { status?: number; json: unknown }

/** Every request the Studio made since serve(), in order. */
export const calls: Call[] = [];
const realFetch = globalThis.fetch;

/** Answer the Studio's requests: `reply` gives the answer for a call, or nothing for a 404 (the loaders keep what they had). */
export function serve(reply: (call: Call) => Reply | undefined): void {
  calls.length = 0;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const call: Call = { method: init?.method ?? 'GET', path: String(url).replace(/^.*\/api/, '/api'), ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}) };
    calls.push(call);
    const answer = reply(call);
    return new Response(JSON.stringify(answer ? answer.json : { error: 'not found' }), { status: answer ? answer.status ?? 200 : 404 });
  }) as typeof fetch;
}

export function hangUp(): void {
  globalThis.fetch = realFetch;
  calls.length = 0;
}

/** Put these plugins in the Studio's catalog store the way a page load does: through GET /api/plugins/catalog. */
export async function seed(...plugins: CatalogPlugin[]): Promise<void> {
  serve((call) => (call.path === '/api/plugins/catalog' ? { json: { plugins } } : undefined));
  await loadCatalog(true);
  calls.length = 0;
}

export const render = (node: ReactNode, at = '/plugins') => renderToStaticMarkup(<MemoryRouter initialEntries={[at]}>{node}</MemoryRouter>);

/** What a person reads in a piece of markup: tags out, entities back, spaces collapsed. */
export const text = (html: string): string =>
  html.replace(/<[^>]*>/g, ' ').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** The first `<tag attr…>…</tag>` of a render ('' when it is not drawn). `attr` is `data-needs` or `data-need="viz-data"`. */
export function part(html: string, tag: string, attr: string): string {
  const marker = attr.includes('=') ? attr : `${attr}="true"`;
  const from = html.indexOf(`<${tag} ${marker}`);
  if (from < 0) return '';
  const to = html.indexOf(`</${tag}>`, from);
  return html.slice(from, to < 0 ? undefined : to + tag.length + 3);
}
