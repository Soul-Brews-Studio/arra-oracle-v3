import { describe, expect, test } from 'bun:test';
import { parseExportArgs, runExportCommand } from '@tools/maw-plugin-arra/commands/export.ts';

type Call = { url: string; init?: RequestInit };

function json(data: unknown): Response {
  return new Response(JSON.stringify(data), {
    headers: { 'content-type': 'application/json' },
  });
}

describe('maw-plugin-arra export command', () => {
  test('parses output aliases for operator CLI usage', () => {
    expect(parseExportArgs(['export', '--out', '/tmp/docs.json']).output).toBe('/tmp/docs.json');
    expect(parseExportArgs(['export', '-o', '/tmp/docs.csv']).output).toBe('/tmp/docs.csv');
    expect(parseExportArgs(['export', '-o=/tmp/docs.jsonl']).output).toBe('/tmp/docs.jsonl');
  });

  test('lists available app export collections', async () => {
    const calls: Call[] = [];

    const output = await runExportCommand(['export'], {
      env: { ORACLE_MCP_HTTP_TOKEN: 'made-up-master', ARRA_API_TOKEN: 'made-up-api' },
      fetch: async (url, init) => {
        calls.push({ url, init });
        return json({ collections: [{ name: 'oracle_documents', docs: 2, formats: ['json', 'csv'] }] });
      },
    });

    expect(calls).toEqual([{ url: 'http://localhost:47778/api/v1/export/app/collections', init: { headers: { authorization: 'Bearer made-up-master' } } }]);
    expect(output).toContain('Collection | Docs | Formats');
    expect(output).toContain('oracle_documents | 2 | json,csv');
  });

  test('runs export, downloads result, and writes output file', async () => {
    const calls: Call[] = [];
    const writes: Array<{ path: string; data: string }> = [];

    const output = await runExportCommand([
      'export',
      '--collection', 'oracle_documents',
      '--format', 'csv',
      '--output', '/tmp/oracle-documents.csv',
    ], {
      env: { ARRA_API_TOKEN: 'made-up-api' },
      fetch: async (url, init) => {
        calls.push({ url, init });
        if (url.endsWith('/api/v1/export/app/run')) {
          return json({ downloadUrl: '/api/v1/export/app/downloads/job-1' });
        }
        return new Response('id,title\n1,Oracle\n', { headers: { 'content-type': 'text/csv' } });
      },
      mkdir: async () => {},
      writeFile: async (path, data) => {
        const text = typeof data === 'string' ? data : new TextDecoder().decode(data);
        writes.push({ path, data: text });
      },
    });

    expect(calls[0]?.url).toBe('http://localhost:47778/api/v1/export/app/run');
    expect(calls[0]?.init?.method).toBe('POST');
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ collection: 'oracle_documents', format: 'csv' });
    expect(calls[1]?.url).toBe('http://localhost:47778/api/v1/export/app/downloads/job-1');
    expect(calls.map(({ init }) => new Headers(init?.headers).get('authorization'))).toEqual(['Bearer made-up-api', 'Bearer made-up-api']);
    expect(writes).toEqual([{ path: '/tmp/oracle-documents.csv', data: 'id,title\n1,Oracle\n' }]);
    expect(output).toContain('exported oracle_documents (csv) -> /tmp/oracle-documents.csv');
  });

  describe('an arra without the arra-export plugin (#3146)', () => {
    const hint = { error: 'moved to plugin', plugin: 'export', repo: 'Soul-Brews-Studio/arra-export', install: 'POST /api/plugins/install ...' };
    const answers: Array<[string, () => Response]> = [
      ['the moved hint', () => Response.json(hint, { status: 404 })],
      ['a bare 404 of an older arra', () => new Response('NOT_FOUND', { status: 404 })],
    ];
    for (const [name, answer] of answers) {
      test(`${name}: listing and running both say where the routes went and how to install them`, async () => {
        await expect(runExportCommand(['export'], { fetch: async () => answer() })).rejects.toThrow('maw plugin install Soul-Brews-Studio/arra-export');
        await expect(runExportCommand(['export', '--collection', 'oracle_documents', '--format', 'csv', '--output', '/tmp/x.csv'], { fetch: async () => answer() }))
          .rejects.toThrow('served by the plugin arra-export');
      });
    }
    test('a 404 the plugin itself answers (unknown collection) is shown as it is, not as a missing plugin', async () => {
      await expect(runExportCommand(['export', '--collection', 'nope', '--format', 'csv', '--output', '/tmp/x.csv'], {
        fetch: async () => Response.json({ success: false, error: 'Unknown export collection: nope' }, { status: 404 }),
      })).rejects.toThrow('HTTP 404 Unknown export collection: nope');
    });
  });
});
