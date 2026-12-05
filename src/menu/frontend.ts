import type { MenuItem } from '../routes/menu/model.ts';

const items: MenuItem[] = [
  { path: '/hub', label: 'Hub', group: 'main', order: 45, source: 'page' },
  { path: '/feed', label: 'Feed', group: 'tools', order: 74, source: 'page', studio: 'feed.buildwithoracle.com' },
  { path: '/schedule', label: 'Schedule', group: 'tools', order: 75, source: 'page', studio: 'schedule.buildwithoracle.com' },
  { path: '/canvas', label: 'Canvas', group: 'tools', order: 80, source: 'page', studio: 'canvas.buildwithoracle.com' },
  { path: '/planets', label: 'Planets', group: 'tools', order: 81, source: 'page', studio: 'canvas.buildwithoracle.com', query: { plugin: 'planets' } },
  { path: '/map', label: 'Map', group: 'tools', order: 82, source: 'page', studio: 'canvas.buildwithoracle.com', query: { plugin: 'map' } },
  { path: '/compare', label: 'Compare', group: 'tools', order: 83, source: 'page' },
  { path: '/evolution', label: 'Evolution', group: 'tools', order: 84, source: 'page' },
  { path: '/memory', label: 'Memory tier', group: 'tools', order: 85, source: 'page' },
  { path: '/memory/consolidation', label: 'Consolidation', group: 'tools', order: 86, source: 'page' },
  { path: '/tools/mcp', label: 'MCP Tools', group: 'tools', order: 87, source: 'page' },
  { path: '/status', label: 'Status', group: 'tools', order: 60, source: 'page' },
  { path: '/tools/metrics', label: 'Metrics', group: 'tools', order: 61, source: 'page' },
  { path: '/tools/config', label: 'Tools config', group: 'tools', order: 62, source: 'page' },
  { path: '/export', label: 'Export', group: 'tools', order: 63, source: 'page' },
  { path: '/fleet-log', label: 'Fleet Log', group: 'tools', order: 41, source: 'page' },
  { path: '/forum', label: 'Forum', group: 'main', order: 40, source: 'page' },
  { path: '/vector', label: 'Vector', group: 'main', order: 11, source: 'page' },
  { path: '/storage', label: 'Storage', group: 'tools', order: 64, source: 'page' },
  { path: '/settings', label: 'Settings', group: 'hidden', order: 99, source: 'page' },
];

export default items;
