// Every call a plugin answers leaves one line in the server's log, like a core route's, and nothing of what the caller sent.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { consoleOf } from '@tests/_support/console-capture.ts';
import { WORD, logKit, tidy } from './kit.ts';

let kit: Awaited<ReturnType<typeof logKit>>;
beforeAll(async () => { kit = await logKit(); });
afterAll(() => kit.close());

test('a route that answers, one that refuses and one that breaks: a line each, without the word in the query and the body', async () => {
  for (const [handler, status] of [['fine', 200], ['bad', 400], ['breaks', 500], ['hangs', 500]]) {
    const lines = await kit.lines('POST', `/api/v1/zz-log/${handler}?q=${WORD}`);
    expect(lines).toEqual([`POST /api/zz-log/${handler} ${status}`]);
  }
});

test('the line has the time and the request\'s id', async () => {
  const said = await consoleOf(() => kit.runtime.callMcpTool('oracle_zz_fine', { q: WORD }));
  expect(said).toMatch(/^MCP zz-log:oracle_zz_fine 200 [\d.]+ms \[-\] \[[^\]]+\]$/);
  expect((await kit.lines('GET', '/api/v1/zz-log/note/x', { 'x-request-id': 'abcd1234' })).length).toBe(1);
});

test('an id in the path is not written: the declared path is', async () => {
  expect(await kit.lines('GET', `/api/v1/zz-log/note/${WORD}?q=${WORD}`)).toEqual(['GET /api/zz-log/note/:id 200']);
  expect(await kit.lines('GET', `/api/v1/zz-log/closed/${WORD}`)).toEqual(['GET /api/zz-log/closed/:id 401']);
  expect(await kit.lines('DELETE', `/api/v1/zz-log/note/${WORD}`)).toEqual(['DELETE /api/zz-log/note/:id 405']);
});

test('the plugin\'s own server and its proxy', async () => {
  expect(await kit.lines('GET', `/api/v1/plugins/zz-log/server/${WORD}?q=${WORD}`)).toEqual(['GET /api/plugins/zz-log/server/* 503']);
  expect(await kit.lines('GET', `/api/v1/zz-log/via/${WORD}?q=${WORD}`)).toEqual(['GET /api/zz-log/via* 502']);
});

test('its tools', async () => {
  for (const [name, status] of [['fine', 200], ['bad', 400], ['breaks', 500]]) {
    expect(tidy(await consoleOf(() => kit.runtime.callMcpTool(`oracle_zz_${name}`, { q: WORD })))).toEqual([`MCP zz-log:oracle_zz_${name} ${status}`]);
  }
});

test('a plugin that calls another: who called whom, under the same request', async () => {
  expect(await kit.lines('POST', '/api/v1/zz-log/asks')).toEqual(['CALL zz-log>zz-other#fine 200', 'POST /api/zz-log/asks 200']);
});
