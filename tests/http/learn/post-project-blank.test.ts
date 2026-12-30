// POST /api/learn: a `project` that is blank after trimming names no project and is stored as NULL, in the row and in
// the log line.
import { expect, test } from 'bun:test';
import { dbMod, postLearn } from './_tenant-kit.ts';

test.each(['', ' ', '   ', '\u00a0'])('a blank project (case %#) is 200 and stored as NULL', async (project) => {
  const res = await postLearn({ pattern: `a note with a blank project ${JSON.stringify(project)}`, project });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(dbMod.sqlite.prepare('SELECT project FROM oracle_documents WHERE id = ?').get(res.body.id)).toEqual({ project: null });
  expect(dbMod.sqlite.prepare('SELECT project FROM learn_log WHERE document_id = ?').get(res.body.id)).toEqual({ project: null });
});
