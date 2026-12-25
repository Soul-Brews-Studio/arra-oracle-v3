// X-Oracle-Caller names a caller in the log line. Anybody can send it, so it is short, plain or `invalid`, and gives nothing.
import { afterEach, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { callerLabel } from '@/util/log-text.ts';
import { logKit } from './kit.ts';

let kit: Awaited<ReturnType<typeof logKit>> | undefined;
afterEach(() => { kit?.close(); kit = undefined; });
const as = (caller: string) => ({ 'x-oracle-caller': caller });

test('the line ends with the label', async () => {
  kit = await logKit();
  expect(await kit.lines('GET', '/api/v1/zz-log/note/x', as('nightly-check_1.2:a'))).toEqual(['GET /api/zz-log/note/:id 200 caller=nightly-check_1.2:a']);
  expect(await kit.lines('GET', '/api/v1/zz-log/note/x')).toEqual(['GET /api/zz-log/note/:id 200']);
});

test('anything else is written as invalid, never as it came', async () => {
  kit = await logKit();
  for (const caller of ['a%0AGET /forged 200', 'a%0a', 'a b', 'x'.repeat(33), 'ชื่อ'.normalize().replace(/[^\x00-\x7f]/g, '\u00e9'), '"', '']) {
    expect([caller, await kit.lines('GET', '/api/v1/zz-log/note/x', as(caller))]).toEqual([caller, ['GET /api/zz-log/note/:id 200 caller=invalid']]);
  }
  for (const caller of ['a\nGET /forged 200', 'a\r\nb', 'a\n']) expect(callerLabel({ get: () => caller } as unknown as Headers)).toBe('invalid');
  expect(callerLabel(new Headers(as('x'.repeat(32))))).toBe('x'.repeat(32));
});

test('refused calls carry it too: 401, 405, and the 404 of a plugin that is switched off', async () => {
  kit = await logKit();
  expect(await kit.lines('GET', '/api/v1/zz-log/closed/x', as('our-check'))).toEqual(['GET /api/zz-log/closed/:id 401 caller=our-check']);
  expect(await kit.lines('DELETE', '/api/v1/zz-log/note/x', as('our-check'))).toEqual(['DELETE /api/zz-log/note/:id 405 caller=our-check']);
  writeFileSync(join(kit.root, 'zz-log', 'plugin.json'), JSON.stringify({ name: 'zz-log', version: '1.0.0', entry: './index.ts', enabled: false }));
  expect(await kit.lines('GET', '/api/v1/zz-log/note/x', as('our-check'))).toEqual(['GET /api/zz-log/note/x 404 caller=our-check']);
});

test('it opens nothing, and the json form holds the label, not the text', async () => {
  kit = await logKit({ LOG_FORMAT: 'json', ORACLE_MCP_HTTP_TOKEN: 'zz-master' });
  for (const [path, status] of [['/api/v1/zz-log/closed/x', 401], ['/api/v1/zz-not-there', 404]] as const) {
    const [line, ...more] = await kit.lines('GET', path, as('zz-master forged'));
    expect(more).toEqual([]);
    expect(line).not.toContain('forged');
    expect(JSON.parse(line!)).toMatchObject({ status, caller: 'invalid' });
  }
});
