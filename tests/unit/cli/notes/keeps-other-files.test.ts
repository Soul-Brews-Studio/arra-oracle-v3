// The move takes a file only when it is sure a private space wrote it. Everything else stays where it is, and is counted.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, count, dbMod, exists, fileOf, filesWith, move, oldNote, oldTrace, own, plan, read, repoRoot, seed, write } from '@tests/_support/move-notes-kit.ts';

const spaces = process.env.ORACLE_PRIVATE_SPACES;
beforeEach(() => { process.env.ORACLE_PRIVATE_SPACES = spaces; clear(); });

const TRACE = 'ψ/memory/learnings/2026-12-05_trace-tide.md';
test('a trace file that a private trace only names stays with the space whose trace wrote it', () => {
  oldTrace('writer', 'default', [TRACE], { writes: TRACE });
  oldTrace('citer', 'relic', [TRACE]);
  expect(count()).toMatchObject({ traces: 0, unsure: 1 });
  expect(move().moved).toBe(0);
  expect(read(TRACE)).toContain('trace words of writer');
});

test('it stays too when the writing trace is gone, or is older than the trace that names it', () => {
  oldTrace('writer', 'default', [TRACE], { writes: TRACE });
  dbMod.sqlite.exec("DELETE FROM trace_log WHERE trace_id = 'writer'");
  oldTrace('citer', 'relic', [TRACE]);
  expect(move().moved).toBe(0);
  const late = 'ψ/memory/learnings/2026-12-05_trace-late.md';
  oldTrace('late', 'relic', [late], { writes: late, createdAt: Date.now() + 3_600_000 });
  expect(count()).toMatchObject({ traces: 0, unsure: 2 });
  expect(exists(TRACE) && exists(late)).toBe(true);
});

test('a trace file two private spaces name stays, and the run goes on with the rest', () => {
  process.env.ORACLE_PRIVATE_SPACES = 'relic,vesper';
  oldTrace('a', 'relic', [TRACE], { writes: TRACE });
  oldTrace('b', 'vesper', [TRACE]);
  oldNote('learning_2026-12-01_free');
  expect([count('relic').unsure, count('vesper').unsure]).toEqual([1, 1]);
  expect(move().moved).toBe(1);
  expect(exists(TRACE)).toBe(true);
});

test('a hand-written file of the default space stays when a private row points at it', () => {
  const file = 'ψ/memory/resonance/keel.md';
  seed({ id: 'resonance_keel', sourceFile: file, createdBy: 'indexer', content: '# Keel\n\nwritten by hand', file: true });
  seed({ id: 'learning_2026-12-01_strange', sourceFile: file, createdBy: 'oracle_learn', content: 'other words' });
  own('learning_2026-12-01_strange');
  expect(count()).toMatchObject({ notes: 0, unsure: 1 });
  expect(move().moved).toBe(0);
  expect(read(file)).toContain('written by hand');
  dbMod.sqlite.exec("DELETE FROM oracle_documents WHERE id = 'resonance_keel'"); // not indexed yet: no row speaks for it
  expect(count()).toMatchObject({ notes: 0, unsure: 1 });
});

test('a file that was there before the private note stays, whatever its text', () => {
  const id = 'learning_2026-12-01_same';
  oldNote(id);
  dbMod.sqlite.prepare('UPDATE oracle_documents SET created_at = ? WHERE id = ?').run(Date.now() + 3_600_000, id);
  expect(count()).toMatchObject({ notes: 0, unsure: 1 });
});

test('a row that wrote no file says nothing about whose a file is', () => {
  const file = 'ψ/memory/learnings/2026-12-01_hand.md';
  seed({ id: 'imported', sourceFile: file, createdBy: 'import-obsidian', content: 'the same words', file: true });
  own('imported');
  expect(plan().files).toEqual([]);
});

test('a finished move never takes a file away again: one that is back under the old name is counted and stays', () => {
  const id = 'learning_2026-12-01_back', file = oldNote(id), text = read(file);
  expect(move().moved).toBe(1);
  write(file, text); // a checkout or a vault pull put it back
  expect(count()).toMatchObject({ back: 1, same: 1, finish: 0, notes: 0 });
  move();
  expect(read(file)).toBe(text);
  seed({ id: 'learning_default_own', sourceFile: file, createdBy: 'oracle_learn', content: text }); // default's note now
  move();
  expect(read(file)).toBe(text);
});

test('an unfinished move asks whose the old file is now, and the plan names what it will take', () => {
  const id = 'learning_2026-12-01_cut', file = oldNote(id);
  expect(() => move((step) => { if (step === 'remove') throw new Error('killed'); })).toThrow('killed');
  expect(count()).toMatchObject({ finish: 1, unsure: 0 });
  expect(plan().finish.map((entry) => entry.from)).toEqual([file]);
  seed({ id: 'other', sourceFile: file, createdBy: 'oracle_learn' });
  expect(count()).toMatchObject({ finish: 0, unsure: 1 });
  move();
  expect(exists(file)).toBe(true);
});

test('the copy keeps the mode of the file, and the old handoffs and files nobody names are counted', () => {
  const id = 'learning_2026-12-01_mode';
  fs.chmodSync(path.join(repoRoot, oldNote(id)), 0o600);
  write('ψ/inbox/handoff/2026-12-01_old.md', 'handoff');
  write('ψ/memory/learnings/2026-12-01_nobody.md', 'nobody');
  expect(plan()).toMatchObject({ handoffs: [path.join(repoRoot, 'ψ/inbox/handoff/2026-12-01_old.md')], unowned: 1 });
  move();
  expect(fs.statSync(path.join(repoRoot, 'ψ', filesWith(`words of ${id}`)[0]!)).mode & 0o777).toBe(0o600);
  expect(exists('ψ/memory/learnings/2026-12-01_nobody.md')).toBe(true);
  expect(exists(fileOf(id))).toBe(false);
});
