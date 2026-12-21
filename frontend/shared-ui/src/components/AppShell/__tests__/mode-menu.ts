/** The Studio menu as an installed server serves it: the default four sections plus what plugins add (Views, Brain, Feed, Workspace, Hub), and Connect under Settings. */
import type { Section } from '../../../sections';

export const FULL: Section[] = [
  { key: 'overview', label: 'Overview', tabs: [{ label: 'Summary', path: '/' }, { label: 'Activity', path: '/activity' }, { label: 'Pulse', path: '/pulse' }, { label: 'Status', path: '/status' }, { label: 'Metrics', path: '/tools/metrics' }] },
  { key: 'search', label: 'Search', tabs: [{ label: 'Search', path: '/search', also: ['/doc'] }, { label: 'Vector', path: '/vector' }, { label: 'Compare methods', path: '/playground' }, { label: 'Compare models', path: '/compare' }, { label: 'Traces', path: '/traces' }] },
  { key: 'memory', label: 'Memory', tabs: [{ label: 'Map', path: '/map' }, { label: 'Planets', path: '/map?view=planets' }, { label: 'Brain', path: '/map?view=brain' }, { label: 'Feed', path: '/feed' }, { label: 'Tiers', path: '/memory' }, { label: 'Dig', path: '/oracle-dig' }] },
  { key: 'workspace', label: 'Workspace', tabs: [{ label: 'Forum', path: '/forum' }, { label: 'Fleet log', path: '/fleet-log' }] },
  { key: 'hub', label: 'Hub', tabs: [{ label: 'Status', path: '/hub' }, { label: 'Nodes', path: '/hub?tab=nodes' }] },
  { key: 'settings', label: 'Settings', tabs: [{ label: 'Access', path: '/settings' }, { label: 'Connect', path: '/connect' }, { label: 'Plugins', path: '/plugins' }, { label: 'Menu editor', path: '/menu' }, { label: 'Content types', path: '/settings/content-types' }, { label: 'MCP tools', path: '/tools/mcp' }, { label: 'Storage', path: '/storage' }, { label: 'Audit log', path: '/audit' }] },
];

/** Every page of FULL, in order, once. */
export const FULL_PATHS = FULL.flatMap((s) => s.tabs.map((t) => t.path));

/** What Oracle mode may show of it: Search, Feed, Brain, Traces, Connect (my AI) and Settings. */
export const ORACLE_PATHS = ['/feed', '/search', '/map?view=brain', '/traces', '/connect', '/settings'];
