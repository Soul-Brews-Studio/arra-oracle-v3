// #3456: `notes reclaim` checks the disk and that nobody else has the database open, then gives the free pages back.
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import { reclaim } from '@/cli/notes/reclaim.ts';
import { notes, seedNote, world } from './_kit.ts';

const roomy = () => world((s) => {
  seedNote(s, 'a');
  s.transaction(() => { for (let i = 0; i < 300; i++) s.query('INSERT INTO oracle_document_content (id, content) VALUES (?, ?)').run(`x${i}`, 'made up words '.repeat(300)); })();
  s.run("DELETE FROM oracle_document_content WHERE id != 'a'");
});

test('refused while another process has the database open; done when it is closed', async () => {
  const w = roomy();
  const server = new Database(w.dbPath);
  server.query('SELECT COUNT(*) FROM oracle_documents').get();
  const refused = await w.run('reclaim', '--apply');
  expect({ code: refused.code, said: refused.out.includes('Stop the server first') }).toEqual({ code: 1, said: true });
  server.close();
  const size = fs.statSync(w.dbPath).size;
  const done = await w.run('reclaim', '--apply');
  expect({ code: done.code, sound: done.out.includes('quick_check ok') }).toEqual({ code: 0, sound: true });
  expect(fs.statSync(w.dbPath).size).toBeLessThan(size / 2);
  expect(w.use((s) => [notes(s), s.query('PRAGMA journal_mode').values()])).toEqual([['a'], [['wal']]]);
});

test('refused when the disk has too little room', () => {
  const w = roomy();
  const lines: string[] = [];
  const sqlite = new Database(w.dbPath);
  const size = fs.statSync(w.dbPath).size;
  expect(reclaim({ sqlite, dbPath: w.dbPath, apply: true, log: (line) => lines.push(line), free: () => 1000 })).toBe(1);
  sqlite.close();
  expect(lines.at(-1)).toBe('refused: not enough free disk');
  expect(fs.statSync(w.dbPath).size).toBe(size);
});
