/**
 * `@arra/ui`: the shared-ui pieces a plugin page bundle may import (docs/design/plugin-sdk.md, page type B). The
 * Studio hands the bundle THIS module instance through the import map, so a plugin's AppLink, useBase and PageShell
 * share the Studio's router and base-path context. The list is the contract: adding a name is a plugin SDK change,
 * and shared-ui/src/__tests__/plugin-ui.test.ts fails until the list there says so too.
 */
export { PageShell } from './components/PageShell';
export { PageHeader } from './components/PageHeader';
export { EmptyState } from './components/EmptyState';
export { Segmented } from './components/Segmented';
export { PillRow, pillClass } from './components/Pills';
export { AppLink, useBase, useNavTo } from './base-path';
export { UI } from './ui-classes';
// Translation (#3161): `useT('<plugin>')` is `t` for a plugin (its own keys first, then core's); `t` and the formatters read the active language.
export { formatD, formatN, t, useLocale, useT } from './i18n';
