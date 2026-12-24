// Barrel — the canonical entry point for `@ui-oracle/shared-ui`.

// Header primitives + composer
export {
  AppHeader,
  defaultCrossOriginHref,
  isVectorPath,
  Brand,
  VersionChip,
  BackendChip,
  HostPicker,
  MainNav,
  ToolsDropdown,
  useMenu,
  useBackendVersion,
  buildNavSet,
  isActivePath,
  reorderNavSet,
  useSpaces,
  pickSpace,
  buildSpaceOptions,
  spaceRowsOf,
  DEFAULT_SPACE_ID,
  listTenants,
  listOwnSpaces,
  fetchTenantStats,
} from './components/AppHeader';
export type {
  BackendStatus,
  NavItem,
  NavSet,
  MenuApiItem,
  CrossOriginResolver,
  MenuConfig,
  SpaceInfo,
  SpaceOption,
} from './components/AppHeader';

// Chrome: the menu as a header (above) or a sidebar, chosen by AppShell; useChromeLayout reads and writes the choice
export { useNavNodes } from './components/AppSidebar/use-nav-nodes';
export { AppSidebar, SidebarPins, SidebarPanel, SidebarGroup, SidebarList, SidebarItem, useSidebarState, setSidebarMode, setSidebarExpandAll, getSidebarState, sidebarReducer, isCollapsed, sectionsToNodes, activeNode, nodePaths } from './components/AppSidebar';
export type { AppSidebarProps, SidebarState, SidebarAction, SidebarNode } from './components/AppSidebar';
export { AppShell, useChromeLayout, getChromeLayout, setChromeLayout, adoptServerLayout, CHROME_KEY, CHROME_AT_KEY, useStudioMode, getStudioMode, setStudioMode, resetStudioMode, STUDIO_MODE_KEY, AdvancedPageNote } from './components/AppShell';
export type { AppShellProps, ChromeLayout, StudioMode } from './components/AppShell';
export { sectionsForMode } from './sections-mode';

// Layout primitives
export { SubNav } from './components/SubNav';
export type { SubNavItem } from './components/SubNav';
export { PageShell } from './components/PageShell';
export { DetailGrid } from './components/DetailGrid';
export { askText, askConfirm } from './components/AppDialog';
export { HostQuestion } from './components/HostQuestion';
export { PageSkeleton } from './components/PageSkeleton';
export { PageColumn, PAGE_COLUMN, PAGE_INSET, SceneTabBar, SCENE_BAR_H, SCENE_HEIGHT } from './components/PageColumn';
export { PageHeader } from './components/PageHeader';
export { PillRow, pillClass } from './components/Pills';
export { Segmented } from './components/Segmented';
export type { SegmentedItem } from './components/Segmented';
export { EmptyState } from './components/EmptyState';
export { SectionLinks, SectionTabs, SectionSubnav, subTabClass, useCurrentTab, useSections, useAllSections, useSubnavSlot, useSubnavClaim, SUBNAV_SLOT_ID } from './components/SectionNav';
export { DEFAULT_SECTIONS, activeTab, getSections, locate, sectionFor, setSections, tabMatches } from './sections';
export { loadSections } from './sections-load';
export { getSpace, setSpace, onSpaceChange, spaceParam, getTenant, setTenant, getTenantToken, setTenantToken, canSendToken, installTenantFetch, loadAgain, ALL_SPACES } from './space';
export { refusalReason, spaceRefusal, useSpaceRefusal } from './space-refusal';
export type { RefusalReason, SpaceRefusal } from './space-refusal';
export type { Section, SectionTab } from './sections';
export { BuildFooter } from './components/BuildFooter';

// Translation: t(), useT(), catalogs and the language (i18n/index.ts)
export { SOURCE_LOCALE, baseLocale, clearNamespace, flatten, formatD, formatN, getLocale, getLocales, hasKey, labelOf, pickLocale, registerCatalog, scoped, setLocale, subscribeI18n, t, translate, useLocale, useT } from './i18n';
export type { Catalog, TFunction, Vars } from './i18n';

// Base-path routing (combined single-origin bundle; identity when standalone)
export { BasePathProvider, useBase, withBase, AppLink, useNavTo } from './base-path';

// Browser storage that never throws
export { safeStorage } from './storage';

// Tokens
export { LAYOUT, CHIP_COLORS } from './tokens';
export type { PageWidth } from './tokens';

// Zebra rows (daisyUI table-zebra): every even row takes the next surface tone, in either theme
export { ZEBRA_ROW, ZEBRA_ROW_HOVER, ZEBRA_CARD_ROW } from './ui-classes';

// Host resolution
export {
  activeHost,
  activeOrigin,
  answerHost,
  apiUrl,
  askedHost,
  clearStoredHost,
  getRecentHosts,
  getStoredHost,
  hostLabel,
  isCanvasHost,
  isDefault,
  isRemote,
  isStudioHost,
  isVectorHost,
  isManuallyDisconnected,
  mayRunScriptFrom,
  setManuallyDisconnected,
  setStoredHost,
  wsUrl,
} from './host';

// Client cache
export { cached, cacheBus, forgetAnswers, localStore, idbStore } from './cache';
export type { CacheEntry, CachePolicy, InvalidationEvent, CacheStore } from './cache';

export { askHost } from './components/AppHeader/HostPicker';
export { UI } from './ui-classes';

// Light / dark (2026-12-09): html[data-theme] = arra | arra-light, saved as arra:theme
export { ThemeToggle } from './components/ThemeToggle';
export { useTheme, getTheme, setTheme, toggleTheme, resetTheme, THEME_KEY, DAISY_THEME } from './theme';
export type { Theme } from './theme';
