// Shared by the content-types tests: the real English catalog, one type factory, a router around a render.
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { registerCatalog, setLocale } from '@ui-oracle/shared-ui';
import en from '../../../locales/en.json';
import type { ContentType } from '../../../api/content-types';

registerCatalog('en', en as Record<string, string>);
setLocale('en');

export const render = (node: ReactNode) => renderToStaticMarkup(createElement(MemoryRouter, null, node));

export const type = (over: Partial<ContentType> & { key: string }): ContentType => ({
  label: { en: over.key[0].toUpperCase() + over.key.slice(1), th: over.key }, extends: 'memory', default_tier: null, from: [], owner: 'core',
  installed: true, enabled: true, nodes: 0, fields: {}, own: [], inherited: [], file: null, ...over,
});
