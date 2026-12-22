/** #3436: FTS5 operators and punctuation around Thai stay plain words; no query is a syntax error. */
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { buildFtsMatchQuery } from '@/search/fts-query.ts';
import { segmentThaiText } from '@/search/fts-text.ts';
import { thaiPhraseRank } from '@/search/thai-phrase-rank.ts';

const QUERIES = [
  '"ปลูกผักสวนครัว"', 'ปลูกผัก"สวนครัว', 'NEAR(ปลูกผัก สวนครัว, 2)', 'ปลูกผัก AND NOT สวนครัว OR', 'ปลูกผัก* ^สวนครัว',
  'content:ปลูกผัก', '((ปลูกผักสวนครัว', '-ปลูกผัก + สวนครัว', "ปลูกผัก'สวนครัว;--", 'ปลูกผักๆ ฯลฯ ๑๒ ฿', '<b>ปลูกผัก</b>',
];

test('Thai queries with FTS5 syntax in them run against FTS5 and find the note', () => {
  const db = new Database(':memory:');
  try {
    db.run("CREATE VIRTUAL TABLE oracle_fts USING fts5(id UNINDEXED, content, concepts, tokenize='porter unicode61')");
    db.run('INSERT INTO oracle_fts VALUES (?, ?, ?)', ['garden', segmentThaiText('ปลูกผักสวนครัวหลังบ้าน'), '']);
    for (const query of QUERIES) {
      const match = buildFtsMatchQuery(query);
      // only quoted terms joined by OR: nothing of the query is left outside a quote
      expect(match.replace(/"[^"]*"/g, 'T')).toMatch(/^T( OR T)*$/);
      const rank = thaiPhraseRank(match);
      const rows = db.query(`SELECT f.id, ${rank.sql} AS score FROM oracle_fts f WHERE oracle_fts MATCH ? ORDER BY score`)
        .all(...rank.params, match) as Array<{ id: string }>;
      expect(rows.map((r) => r.id)).toEqual(['garden']);
    }
  } finally { db.close(); }
});
