import { route } from '../route.ts';
import { serializeToolConfig } from './tools-config.ts';

export default route('GET /api/settings/tools', (app, path) => app.get(path, () => serializeToolConfig(), {
  detail: {
    tags: ['settings'],
    menu: { group: 'tools', path: '/tools/config', order: 120 },
    summary: 'Read MCP tool enablement config',
  },
}));
