/** The move of a private space's old files writes into each copy whose it is (src/indexer/note-head.ts), and leaves the rest of the text, what replaced the note too. */
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { backup, clear, dbMod, fileOf, move, oldNote, oldTrace, plan, read, repoRoot, seed, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { headOf } from '@/indexer/note-head.ts';

const HERS = { spaces: ['relic'], private: 'yes', replaced: null } as const;
const journal = () => read('ψ/tenants/relic/.moved-files.jsonl');
beforeEach(clear);

test('a note, a trace\'s file and a note with a head of its own: each copy says whose it is, the words below stay', () => {
  const plain = 'learning_2026-12-01_alder', headed = 'learning_2026-12-02_birch', trace = 'ψ/memory/learnings/2026-12-02_trace-elm.md';
  oldNote(plain, '# Alder\n\nwords\n');
  oldNote(headed, '---\ntitle: Birch\narra_space: default\narra_private: false\narra_superseded_by: "learning_x"\n---\n\n# Birch\n\nwords\n');
  oldTrace('elm', 'relic', [trace], { writes: trace });
  const old = read(trace);
  expect(move()).toMatchObject({ moved: 3, failed: [] });
  expect(read(sourceOf(plain)!)).toBe('---\narra_space: relic\narra_private: true\n---\n# Alder\n\nwords\n');
  expect(read(sourceOf(headed)!)).toBe('---\ntitle: Birch\narra_space: relic\narra_private: true\narra_superseded_by: "learning_x"\n---\n\n# Birch\n\nwords\n');
  const moved = (JSON.parse((dbMod.sqlite.query('SELECT found_learnings AS f FROM trace_log').get() as { f: string }).f) as string[])[0]!;
  expect(headOf(read(moved))).toEqual(HERS as never);
  expect(read(moved).replace(/^arra_.*\n/gm, '')).toBe(old);
});

test('a file that is not UTF-8 text goes as it is, byte for byte', () => {
  const id = 'learning_2026-12-01_latin', bytes = Buffer.concat([Buffer.from('# Note\n\ncaf'), Buffer.from([0xe9]), Buffer.from(' words of the note\n')]);
  oldNote(id, bytes.toString('utf-8'));
  fs.writeFileSync(path.join(repoRoot, fileOf(id)), bytes);
  expect(move()).toMatchObject({ moved: 1 });
  expect(fs.readFileSync(path.join(repoRoot, sourceOf(id)!)).equals(bytes)).toBe(true);
});

test('a run that was cut short after the copy, and one whose file was edited meanwhile: one copy, and nothing is set aside', () => {
  const id = 'learning_2026-12-01_cedarwood', name = fileOf(id);
  const head = `---\narra_id: ${id}\n`, words = '---\n\n# Note\n\nfirst words\n';
  oldNote(id, head + words);
  expect(() => move((step) => { if (step === 'row') throw new Error('killed'); })).toThrow('killed');
  expect(sourceOf(id)).toBe(name);
  write(name, `${head}${words}and a line more\n`); // between the two runs
  expect(move()).toMatchObject({ moved: 1 });
  const at = sourceOf(id)!, folder = path.dirname(path.join(repoRoot, at));
  expect(read(at)).toBe(`${head}arra_space: relic\narra_private: true\n${words}and a line more\n`);
  expect(fs.readdirSync(folder)).toEqual([path.basename(at)]);
  expect(journal().split('\n').filter((line) => line.includes('"copy"'))).toHaveLength(2);
});

test('the old bytes are in the backup, and an old file that comes back is known by them', () => {
  const id = 'learning_2026-12-01_dogwood', text = '# Dogwood\n\nwords\n', at = backup();
  oldNote(id, text);
  expect(move(undefined, { backup: at })).toMatchObject({ moved: 1 });
  const { files } = JSON.parse(fs.readFileSync(path.join(at, 'backup.json'), 'utf-8')) as { files: Array<{ at: string; from: string }> };
  expect(fs.readFileSync(path.join(at, files.find((file) => file.from === fileOf(id))!.at), 'utf-8')).toBe(text);
  write(fileOf(id), text); // from somebody's own backup
  expect(plan().counts.find((count) => count.space === 'relic')).toMatchObject({ notes: 0, back: 1, same: 1 });
});

test('what a tool of another space wrote under the same name stays without a word of this one', () => {
  oldNote('learning_2026-12-01_elder');
  seed({ id: 'learning_2026-12-02_open', sourceFile: fileOf('learning_2026-12-02_open'), createdBy: 'oracle_learn', content: '# Open\n\nwords\n', file: true });
  move();
  expect(read(fileOf('learning_2026-12-02_open'))).toBe('# Open\n\nwords\n');
});
