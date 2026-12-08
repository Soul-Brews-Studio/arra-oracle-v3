import { describe, expect, test } from 'bun:test';
import { listCanvasPlugins, findCanvasPlugin } from '@/canvas/plugins.ts';
import { canvasPluginsCommand } from '@/cli/commands/canvas-plugins.ts';

describe('canvas plugin registry', () => {
  test('registers three and react canvas plugins', () => {
    const plugins = listCanvasPlugins();
    expect(plugins.map((plugin) => plugin.id)).toContain('wave');
    expect(plugins.map((plugin) => plugin.id)).toContain('map');
    expect(plugins.map((plugin) => plugin.id)).toContain('planets');
    expect(listCanvasPlugins('react').map((plugin) => plugin.id)).toEqual(['map', 'planets']);
    expect(findCanvasPlugin('map')).toMatchObject({ kind: 'react', renderer: 'KnowledgeMapCanvas' });
  });

  test('lists canvas plugins through CLI command', async () => {
    const lines: string[] = [];
    const originalLog = console.log;
    console.log = (message?: unknown) => lines.push(String(message));
    try {
      expect(await canvasPluginsCommand(['canvas-plugins', '--kind', 'react'])).toBe(0);
    } finally {
      console.log = originalLog;
    }
    expect(lines.join('\n')).toContain('map\treact\tKnowledge Map');
    expect(lines.join('\n')).toContain('planets\treact\tPlanets');
  });
});
