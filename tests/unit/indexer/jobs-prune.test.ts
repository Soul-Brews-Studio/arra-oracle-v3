/**
 * Finished jobs leave the queue, and a deleted document takes its jobs with it (database audit 2026-12-08:
 * 1.59 M rows nobody removed, 18,498 of them for documents that no longer existed).
 */
import { describe, expect, test } from 'bun:test';
import Database from 'bun:sqlite';
import { readFileSync } from 'node:fs';
import { DONE_KEEP_MS, pruneFinishedJobs } from '@/indexer/jobs.ts';

function queue(): Database {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE indexing_jobs (id TEXT PRIMARY KEY, doc_id TEXT NOT NULL, model_key TEXT NOT NULL,
    collection TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT 0, claimed_at INTEGER, finished_at INTEGER, error TEXT)`);
  return db;
}
const add = (db: Database, id: string, status: string, finishedAt: number | null, docId = 'd1') =>
  db.prepare('INSERT INTO indexing_jobs (id, doc_id, model_key, collection, status, finished_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, docId, 'm', 'c', status, finishedAt);
const ids = (db: Database) => (db.prepare('SELECT id FROM indexing_jobs ORDER BY id').all() as Array<{ id: string }>).map((r) => r.id);

describe('pruneFinishedJobs', () => {
  test('removes done jobs older than the keep window and nothing else', () => {
    const db = queue();
    const now = 10 * DONE_KEEP_MS;
    add(db, 'old-done', 'done', now - DONE_KEEP_MS - 1);
    add(db, 'new-done', 'done', now - DONE_KEEP_MS + 1);
    add(db, 'old-error', 'error', now - 5 * DONE_KEEP_MS);
    add(db, 'pending', 'pending', null);
    expect(pruneFinishedJobs(db, now)).toBe(1);
    expect(ids(db)).toEqual(['new-done', 'old-error', 'pending']);
    expect(pruneFinishedJobs(db, now)).toBe(0);
  });
});

describe('migration 0048', () => {
  test('deleting a document deletes its jobs, and only its jobs', () => {
    const db = queue();
    db.exec('CREATE TABLE oracle_documents (id TEXT PRIMARY KEY)');
    db.exec(readFileSync('src/db/migrations/0048_indexing_jobs_follow_document.sql', 'utf8'));
    db.exec("INSERT INTO oracle_documents VALUES ('d1'), ('d2')");
    add(db, 'a', 'pending', null, 'd1');
    add(db, 'b', 'done', 1, 'd1');
    add(db, 'c', 'pending', null, 'd2');
    db.exec("DELETE FROM oracle_documents WHERE id = 'd1'");
    expect(ids(db)).toEqual(['c']);
  });

  test('the journal stays in time order, so the migrator never skips a new entry', () => {
    const { entries } = JSON.parse(readFileSync('src/db/migrations/meta/_journal.json', 'utf8')) as { entries: Array<{ idx: number; when: number; tag: string }> };
    const newest = entries[entries.length - 1];
    // Drizzle applies only entries newer than the last applied `when`: the newest entry must also be the largest.
    expect(Math.max(...entries.map((e) => e.when))).toBe(newest.when);
    expect(entries.map((e) => e.idx)).toEqual(entries.map((_, i) => i));
  });
});
