import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { installSlowSqlLog } from '@/db/slow-sql.ts';

test('a statement slower than the threshold is logged with its SQL', () => {
  const lines: string[] = [];
  const warn = console.warn;
  console.warn = (m: string) => { lines.push(m); };
  try {
    expect(installSlowSqlLog({ ORACLE_LOG_SLOW_SQL_MS: '1' })).toBe(true);
    const db = new Database(':memory:');
    db.query('WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM n WHERE x < 300000) SELECT count(*) AS c FROM n').get();
    expect(lines.some((l) => l.startsWith('[slow-sql]') && l.includes('WITH RECURSIVE'))).toBe(true);
  } finally { console.warn = warn; }
});
