import { describe, expect, test } from 'bun:test';
import { runGate } from '../../../scripts/plugin-split-gate.ts';
import { find, plugin } from './fixture.ts';

const run = async (opts: Parameters<typeof plugin>[0]) => (await runGate({ dir: plugin(opts) })).checks;

describe('the loader check', () => {
  test('a manifest the loader refuses is named with the loader\'s own error', async () => {
    const c = find(await run({ manifest: { name: 'Bad Name' } }), 'loader');
    expect(c.level).toBe('fail');
    expect(c.detail).toContain('manifest.name');
  });

  test('a relative route path fails', async () => {
    const c = find(await run({ manifest: { apiRoutes: [{ path: 'api/x', methods: ['GET'], handler: 'list' }] } }), 'loader');
    expect(c).toMatchObject({ level: 'fail', detail: expect.stringContaining('absolute path') });
  });

  test('a missing entry file fails', async () => {
    const c = find(await run({ manifest: { entry: './nope.ts' } }), 'loader');
    expect(c).toMatchObject({ level: 'fail', detail: expect.stringContaining('does not exist') });
  });

  test('plugin.json that is not JSON fails', async () => {
    expect(find(await run({ files: { 'plugin.json': '{ nope' } }), 'loader').detail).toContain('not JSON');
  });
});

describe('the handler check', () => {
  test('a handler index.ts does not export fails', async () => {
    const c = find(await run({ files: { 'index.ts': 'export const list = () => ({}); export const sampleTool = () => ({});\n' } }), 'handlers');
    expect(c).toMatchObject({ level: 'fail', detail: expect.stringContaining('item is not an exported function') });
  });

  test('a typo the loader would hide behind a default export is named as such', async () => {
    const c = find(await run({ files: { 'index.ts': 'export const list = () => ({}); export const sampleTool = () => ({}); export default () => ({});\n' } }), 'handlers');
    expect(c.detail).toContain('silently call default');
  });

  test('a route with no handler fails', async () => {
    const c = find(await run({ manifest: { apiRoutes: [{ path: '/api/sample', methods: ['GET'] }] } }), 'handlers');
    expect(c).toMatchObject({ level: 'fail', detail: expect.stringContaining('names no handler') });
  });

  test('an entry that throws on import fails', async () => {
    const c = find(await run({ files: { 'index.ts': "throw new Error('boom');\n" } }), 'handlers');
    expect(c).toMatchObject({ level: 'fail', detail: expect.stringContaining('boom') });
  });
});
