/**
 * Test setup, imported FIRST: bun has no DOM, and the sidebar and chrome stores read localStorage and
 * `document.documentElement.dataset` when they load. A Map-backed localStorage and a bare documentElement stand in.
 * Also the one menu fixture both layouts are drawn from, and `render`, a server render inside a router.
 */
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import type { Section } from '../../../sections';

// Studio mode (use-studio-mode.ts): a browser that never chose draws Oracle mode, a few pages. These tests are about the menu
// fixture below, so this browser has chosen Advanced; the mode tests clear it and say which they want.
const data = new Map<string, string>([['arra:studio-mode', 'advanced']]);
const g = globalThis as Record<string, unknown>;
g.localStorage = {
  getItem: (k: string) => data.get(k) ?? null,
  setItem: (k: string, v: string) => { data.set(k, String(v)); },
  removeItem: (k: string) => { data.delete(k); },
  clear: () => data.clear(),
};
g.document = { documentElement: { dataset: {} as Record<string, string> } };

export const storage = g.localStorage as Storage;
export const html = () => (g.document as { documentElement: { dataset: Record<string, string> } }).documentElement.dataset;

/** Five pages in three sections, with a query path and a section of one page, like the server's menu. */
export const MENU: Section[] = [
  { key: 'overview', label: 'Overview', tabs: [{ label: 'Summary', path: '/summary' }, { label: 'Activity', path: '/activity' }] },
  { key: 'hub', label: 'Hub', tabs: [{ label: 'Status', path: '/hub' }, { label: 'Nodes', path: '/hub?tab=nodes' }] },
  { key: 'ask', label: 'Ask', tabs: [{ label: 'Ask', path: '/ask' }] },
];

export const render = (node: ReactNode, at = '/summary') => renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [at] }, node));

/** The page links in server-rendered markup, minus the brand link. */
export function hrefs(markup: string): string[] {
  return [...markup.matchAll(/<a\b[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => !tag.includes('sb-brand'))
    .map((tag) => /href="([^"]*)"/.exec(tag)?.[1]?.replaceAll('&amp;', '&') ?? '');
}
