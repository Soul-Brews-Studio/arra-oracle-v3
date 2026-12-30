import { afterAll, expect, setSystemTime, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { postLearn, repoRoot } from './_tenant-kit.ts';

const savedTz = process.env.TZ;
afterAll(() => {
  setSystemTime();
  if (savedTz === undefined) delete process.env.TZ;
  else process.env.TZ = savedTz;
});

// #3510: 23:00 UTC on the 22nd is already the 23rd in GMT+7.
test('a learned note is dated by the local time of the server, in its name and in its head', async () => {
  process.env.TZ = 'Asia/Bangkok';
  setSystemTime(new Date('2026-12-22T23:00:00Z'));
  const res = await postLearn({ pattern: 'dated by local time' });
  expect(res.status).toBe(200);
  expect(res.body.id).toStartWith('learning_2026-12-23_');
  expect(res.body.file).toContain('/2026-12-23_');
  expect(readFileSync(path.join(repoRoot, res.body.file), 'utf-8')).toContain('\ncreated: 2026-12-23\n');
});
