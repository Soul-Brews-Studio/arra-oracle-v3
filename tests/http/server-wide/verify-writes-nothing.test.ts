// GET /api/verify asked by a page of another site changes no row, whoever's browser it is and whatever the query says.
import { expect, test } from 'bun:test';
import { HOSTED, MASTER, from, login, serverWide } from './kit.ts';

const { send, sqlite } = await serverWide({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test' });
const rows = () => JSON.stringify(sqlite.query('SELECT * FROM oracle_documents ORDER BY id').all());

test('from another site: refused or a report, and every row as it was', async () => {
  const before = rows();
  expect(before).toContain('zz-note'); // its file is not there: a check that writes would mark it
  for (const query of ['', '?check=false', '?check=true', '?check=0']) for (const headers of [from('https://zz.example.test'), { ...login('boss@acme.test'), ...from('https://zz.example.test') }, { ...login('boss@acme.test'), ...from(HOSTED) }, login('boss@acme.test')]) {
    await send('GET', `verify${query}`, headers);
    expect([query, headers, rows()]).toEqual([query, headers, before]);
  }
});
