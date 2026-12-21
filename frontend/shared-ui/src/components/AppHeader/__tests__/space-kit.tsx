/**
 * Shared by the Space picker tests: the browser stand-ins (sidebar env) installed before shared-ui loads, the real en
 * catalog, a made-up set of spaces, and a server render of the avatar row (bun has no DOM).
 */
import '../../AppSidebar/__tests__/env';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { registerCatalog, setLocale } from '../../../i18n';
import en from '../../../../../src/locales/en.json';
import { SpaceAvatars } from '../SpaceAvatars';
import { buildSpaceOptions, type SpaceInfo } from '../space-options';

registerCatalog('en', en as Record<string, string>);
setLocale('en');

/** This machine's own space (the default tenant) and five made-up organisations hosted beside it (they hold most notes). */
export const OWN: SpaceInfo[] = [{ id: 'self', label: 'This machine', docs: 500, role: 'self' }];
export const ORGS: SpaceInfo[] = [
  { id: 'tenant:org-a', label: 'org-a', docs: 1200, role: 'oracle' },
  { id: 'tenant:blue-river', label: 'blue-river', docs: 300, role: 'oracle' },
  { id: 'tenant:cedar', label: 'cedar', docs: 1, role: 'oracle' },
  { id: 'tenant:acme', label: 'Acme Works', docs: 1, role: 'oracle' },
  { id: 'tenant:echo', label: 'echo', docs: 1, role: 'oracle' },
];
/** `n` organisations, for the "+N" overflow. */
export const many = (n: number): SpaceInfo[] => Array.from({ length: n }, (_, i) => ({ id: `tenant:org${i}`, label: `Org ${i}`, docs: i, role: 'oracle' as const }));

export const options = (orgs: SpaceInfo[] = ORGS) => buildSpaceOptions(OWN, orgs, 'Everything');

export const drawRow = (currentId = 'all', orgs: SpaceInfo[] = ORGS, wrap = false) =>
  renderToStaticMarkup(createElement(SpaceAvatars, { options: options(orgs), currentId, onPick: () => {}, wrap }));

/** Each avatar radio's opening tag, in order. */
export const radios = (markup: string) => [...markup.matchAll(/<button[^>]*role="radio"[^>]*>/g)].map((m) => m[0]);
