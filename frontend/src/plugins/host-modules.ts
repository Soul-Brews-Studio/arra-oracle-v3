/**
 * The modules the Studio lends to a plugin page bundle (docs/design/plugin-sdk.md, page type B). A bundle is built
 * with these specifiers external; index.html's import map points each at a shim in public/plugin-host/, and the shim
 * re-exports what is on `globalThis.__arraHost`, set here. So a plugin runs on the Studio's own React, router and
 * shared UI: one copy of each in the page, and hooks, router and base-path context work across the two.
 * Shims are generated (scripts/plugin-host-shims.ts); a test fails when they and this list disagree.
 */
import * as React from 'react';
import * as ReactDomClient from 'react-dom/client';
import * as JsxRuntime from 'react/jsx-runtime';
import { Link, NavLink, Navigate, Outlet, useHref, useLinkClickHandler, useLocation, useMatch, useNavigate, useParams, useResolvedPath, useSearchParams } from 'react-router-dom';
import * as UiShared from '@ui-oracle/shared-ui/plugin-ui';

/** A namespace as a flat object: named exports, plus what a CommonJS default carries (react). */
const flat = (ns: object): Record<string, unknown> => {
  const def = (ns as { default?: unknown }).default;
  return Object.assign({} as Record<string, unknown>, def && typeof def === 'object' ? def : {}, ns);
};

/**
 * The router a page may use. A list, not the whole package: `import * as` would keep every export of react-router-dom
 * in the Studio bundle (+168 kB measured), and a short list is a contract a plugin can rely on.
 */
const Router = { Link, NavLink, Navigate, Outlet, useHref, useLinkClickHandler, useLocation, useMatch, useNavigate, useParams, useResolvedPath, useSearchParams };

/** Import specifier (what a plugin bundle leaves external) to the module the Studio lends. */
export const HOST_MODULES: Record<string, Record<string, unknown>> = {
  react: flat(React),
  'react-dom/client': flat(ReactDomClient),
  'react/jsx-runtime': flat(JsxRuntime),
  'react-router-dom': flat(Router),
  '@arra/ui': flat(UiShared),
};

/** Shim file (public/plugin-host/) per specifier. */
export const HOST_SHIMS: Record<string, string> = {
  react: 'react.mjs',
  'react-dom/client': 'react-dom-client.mjs',
  'react/jsx-runtime': 'jsx-runtime.mjs',
  'react-router-dom': 'router.mjs',
  '@arra/ui': 'ui.mjs',
};

export function installPluginHostModules(): void {
  (globalThis as { __arraHost?: unknown }).__arraHost = HOST_MODULES;
}
