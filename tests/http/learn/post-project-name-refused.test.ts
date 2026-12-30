// POST /api/learn: a `project` that is not a project name is 400 before anything is written: no row, no log line, no
// file. A line break or another control character counts wherever it is, also first or last, also when the value holds
// nothing else. The route derives nothing
// from `source`, so a source is never a project.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, postLearn, repoRoot } from './_tenant-kit.ts';

const count = (table: string) => (dbMod.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const files = () => fs.readdirSync(path.join(repoRoot, 'ψ/memory/learnings')).sort();
const REFUSED = ['../..', 'github.com/../..', '..', './x', 'owner/..', 'own\\er/repo', 'owner/re\u0000po', 'owner/re\npo', 'a//b', `owner/${'r'.repeat(300)}`,
  'a/b\n', '\na/b', 'a/b\r\n\t', '\ta/b', 'a/b\u0085', '\u2028a/b', 'a/b\u2029', 'a/\u2028b', '/tmp/../x', 'https://github.com/../up/',
  '\n', '\t', '\u2028', ' \r\n ', '../../github.com/o/r', 'x//github.com/o/r'];

test.each(REFUSED)('a project that is not a project name (case %#) is 400 and nothing is stored', async (project) => {
  const before = { docs: count('oracle_documents'), log: count('learn_log'), files: files(), around: fs.readdirSync(path.dirname(repoRoot)).sort() };
  const res = await postLearn({ pattern: 'a refused project', project });
  expect(res.status).toBe(400);
  expect(res.body.error).toContain('Invalid project');
  expect({ docs: count('oracle_documents'), log: count('learn_log'), files: files(), around: fs.readdirSync(path.dirname(repoRoot)).sort() }).toEqual(before);
});

test('a source that looks like a path is only a source: 200, project NULL', async () => {
  const res = await postLearn({ pattern: 'a source is not a project', source: 'rrr: ../..' });
  expect(res.status).toBe(200);
  const row = dbMod.sqlite.prepare('SELECT project FROM oracle_documents WHERE id = ?').get(res.body.id) as { project: string | null };
  expect(row.project).toBeNull();
});
