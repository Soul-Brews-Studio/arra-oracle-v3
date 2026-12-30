// Shared by the Oracle-mode tests: the browser stand-ins (localStorage, documentElement) installed BEFORE shared-ui loads, the real
// English and Thai catalogs, and a render inside a router.
import '../../../shared-ui/src/components/AppSidebar/__tests__/env';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { registerCatalog, setLocale } from '@ui-oracle/shared-ui';
import en from '../../locales/en.json';
import th from '../../locales/th.json';

registerCatalog('en', en as Record<string, string>);
registerCatalog('th', th as Record<string, string>);
setLocale('en');

export const draw = (node: ReactNode, at = '/') => renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [at] }, node));
