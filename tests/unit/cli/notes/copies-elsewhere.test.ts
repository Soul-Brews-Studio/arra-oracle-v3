// Copies of a private note under another name than the note's own row has: a link, a project path of the vault repo, a hub, a
// mined folder, a file that is gone. The move finds them by the end of the path, by the id and by the words, and leaves alone
// what only looks alike.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { found } from '@tests/_support/space-notes-kit.ts';
import { clear, dbMod, fileOf, longText, move, oldNote, oldTrace, plan, repoRoot, seed, sourceOf, vaultRoot, write } from '@tests/_support/move-notes-kit.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { closedAmong } from '@/indexer/closed-notes.ts';
import { leaveOutOthers } from '@/indexer/leave-out.ts';

const PROJECT = 'github.com/acme/app';
const left = () => countPrivateLeft(dbMod.sqlite, repoRoot);
const has = (id: string) => sourceOf(id) !== undefined;
const copy = (id: string, sourceFile: string, content: string, createdBy = 'indexer') => seed({ id, sourceFile, createdBy, content });
beforeEach(clear);

for (const [length, words] of [['short', (word: string) => `the ${word} words of this note\n`], ['long', longText]] as const) {
  test(`${length}: the copy under a project path, in a hub and in a mined folder goes; the count says so before`, () => {
    const id = `learning_2026-12-03_mossgate-${length}`, text = words('mossgate'), file = fileOf(id), name = path.basename(file);
    oldNote(id, text);
    copy(`${id}_0`, `${PROJECT}/${file}`, text);
    copy(`${id}__chunk_1`, `${PROJECT}/${file}`, `t - part: ${text.split('\n')[0]}`, 'oracle_learn'); // the title an index run puts before a section
    copy(`hub:org:${file}`, `hub:org/${file}`, text, 'someone');
    copy(`mine_abc__chunk_0`, `mine/learnings/${name}`, text, 'mine');
    expect(left().copies).toBe(4);
    expect(move()).toMatchObject({ moved: 1, copies: 4 });
    expect(found('mossgate', 'default')).toEqual([]);
    expect(found('mossgate', 'relic')).toContain(id);
    expect(left()).toMatchObject({ copies: 0, files: 0, unsure: 0 });
  });
}

test('one file under two names, because the ψ is a link into the vault: also a copy whose words are older', () => {
  const id = 'learning_2026-12-03_fernlock', file = fileOf(id), inVault = `${PROJECT}/${file}`;
  fs.mkdirSync(path.join(vaultRoot, PROJECT, path.dirname(file)), { recursive: true });
  fs.writeFileSync(path.join(vaultRoot, inVault), `---\narra_id: ${id}\n---\n\nthe fernlock words\nedited since\n`);
  seed({ id, sourceFile: inVault, createdBy: 'oracle_learn', content: 'the fernlock words' });
  dbMod.sqlite.query("UPDATE oracle_documents SET tenant_id = 'relic' WHERE id = ?").run(id);
  fs.mkdirSync(path.join(repoRoot, 'ψ/memory'), { recursive: true });
  fs.symlinkSync(path.join(vaultRoot, PROJECT, 'ψ/memory/learnings'), path.join(repoRoot, 'ψ/memory/learnings'));
  copy(`${id}_0`, file, 'other fernlock words, from before the edit');
  expect(plan(vaultRoot).counts[0]).toMatchObject({ notes: 1, copies: 1 });
  move(undefined, { plan: plan(vaultRoot) });
  expect(has(`${id}_0`)).toBe(false);
});

test('the note was edited by hand, so its file stays: copies of the text its row holds go all the same, another text is closed and counted', () => {
  const id = 'learning_2026-12-03_plan', file = oldNote(id, longText('mossgate'));
  fs.writeFileSync(path.join(repoRoot, file), `${longText('mossgate')}\nedited since\n`);
  copy(`${id}_0`, file, longText('mossgate').slice(0, 400));
  copy(`${id}_1`, file, 'words of somebody else that only have the name of the note, long enough to count');
  move();
  expect([has(`${id}_0`), has(`${id}_1`), fs.existsSync(path.join(repoRoot, file))]).toEqual([false, true, true]);
  expect(left().unsure).toBeGreaterThan(0);
  expect([...closedAmong(dbMod.sqlite, [`${id}_1`])]).toEqual([`${id}_1`]);
});

test('the same dated file name in another project with other words is closed and counted; a tool\'s own note and a row from before stay open', () => {
  const id = 'learning_2026-12-03_guide', file = fileOf(id);
  oldNote(id, 'the mossgate guide\n');
  copy('learning_2026-12-03_guide_7', `github.com/other/box/${file}`, 'how to bake bread at home, step by step');
  seed({ id: 'own-guide', sourceFile: `github.com/third/box/${file}`, createdBy: 'oracle_learn', content: 'the mossgate guide\n' });
  copy('mine_old__chunk_0', 'mine/notes/2026-12-03_guide.md', 'the mossgate guide\n', 'mine');
  dbMod.sqlite.query('UPDATE oracle_documents SET created_at = ?1, indexed_at = ?1').run(Date.now());
  dbMod.sqlite.query("UPDATE oracle_documents SET indexed_at = 1 WHERE id = 'mine_old__chunk_0'").run();
  expect(plan().alike).toEqual(['learning_2026-12-03_guide_7']);
  move();
  expect(left().unsure).toBe(1);
  expect([...closedAmong(dbMod.sqlite, ['learning_2026-12-03_guide_7', 'own-guide', 'mine_old__chunk_0'])]).toEqual(['learning_2026-12-03_guide_7']);
  for (const row of ['learning_2026-12-03_guide_7', 'own-guide', 'mine_old__chunk_0']) expect([row, has(row)]).toEqual([row, true]);
});

test('half the words are the note\'s: left, named in the plan, and the health number is not 0', () => {
  const id = 'learning_2026-12-03_plan', file = fileOf(id);
  oldNote(id, 'the first mossgate line is long enough\nand the second line\n');
  copy(`${id}_0`, `${PROJECT}/${file}`, 'the first mossgate line is long enough\nsomething nobody wrote there\n');
  expect(plan().alike).toEqual([`${id}_0`]);
  expect(left()).toMatchObject({ copies: 0, files: 1, unsure: 1 });
  move();
  expect(has(`${id}_0`)).toBe(true);
  expect(left()).toMatchObject({ files: 0, unsure: 1 });
});

test('the file is gone: the copies of a trace\'s file and of a note with a chosen id go too', () => {
  const trace = 'ψ/memory/learnings/2026-12-02_trace-merger.md';
  oldTrace('merger', 'relic', [trace]);
  copy('learning_2026-12-02_trace-merger_0', trace, 'mossgate merger words');
  seed({ id: 'my-plan', sourceFile: 'ψ/memory/learnings/plan.md', createdBy: 'oracle_learn', content: 'the mossgate plan is this' });
  dbMod.sqlite.query("UPDATE oracle_documents SET tenant_id = 'relic' WHERE id = 'my-plan'").run();
  copy('learning_plan_0', 'ψ/memory/learnings/plan.md', 'the mossgate plan is this');
  expect(left().copies).toBe(2);
  move();
  expect(found('mossgate', 'default')).toEqual([]);
  // another space's trace names the file too: nobody can say whose it is
  oldTrace('both-1', 'relic', ['ψ/memory/learnings/2026-12-02_trace-both.md']); oldTrace('both-2', 'cedar', ['ψ/memory/learnings/2026-12-02_trace-both.md']);
  copy('learning_2026-12-02_trace-both_0', 'ψ/memory/learnings/2026-12-02_trace-both.md', 'shared words');
  expect(plan().alike).toEqual(['learning_2026-12-02_trace-both_0']);
});

test('the vault repo is not here: the rows are put right anyway, the file is counted, and it moves when the repo is back', () => {
  const id = 'learning_2026-12-03_cedarhill', dist = 'learning_2026-12-03_dist', at = (note: string) => `${PROJECT}/${fileOf(note)}`;
  seed({ id, sourceFile: at(id), createdBy: 'oracle_learn', content: 'the mossgate hill words' });
  dbMod.sqlite.query("UPDATE oracle_documents SET tenant_id = 'relic' WHERE id = ?").run(id);
  copy(`${id}_0`, at(id), 'the mossgate hill words');
  oldTrace('t', 'relic', []);
  seed({ id: dist, sourceFile: at(dist), createdBy: 'oracle_learn', content: 'distilled mossgate words' });
  dbMod.sqlite.query("UPDATE oracle_documents SET created_at = 1000 WHERE id = ?").run(dist);
  dbMod.sqlite.query("UPDATE trace_log SET distilled_to_id = ?, distilled_at = 1000 WHERE trace_id = 't'").run(dist);
  expect(plan()).toMatchObject({ distilled: { give: [dist] }, rowsOnly: [{ space: 'relic', id: dist }] });
  expect(move()).toMatchObject({ moved: 0, given: 1, copies: 1 });
  expect(found('mossgate', 'default')).toEqual([]);
  expect(found('mossgate', 'relic').sort()).toEqual([id, dist].sort());
  expect(left()).toMatchObject({ copies: 0, files: 2 }); // it is not finished, and the count says so
});

test('an index run of default takes out what it holds under another name', () => {
  const id = 'learning_2026-12-03_mossgate', text = 'the mossgate words of this note';
  oldNote(id, text);
  copy('mine_x__chunk_0', `mine/learnings/${path.basename(fileOf(id))}`, text, 'mine');
  copy('mine_y__chunk_0', 'mine/learnings/other.md', 'words about bread and butter', 'mine');
  leaveOutOthers(dbMod.sqlite, dbMod.db as never, [], 'default', repoRoot);
  expect([has('mine_x__chunk_0'), has('mine_y__chunk_0'), has(id)]).toEqual([false, true, true]);
});

test('a distilled note whose file does not show that the distill wrote it is named as left, not as handed over', () => {
  const dist = 'learning_2026-12-03_old-dist';
  oldTrace('t', 'relic', []);
  seed({ id: dist, sourceFile: fileOf(dist), createdBy: 'oracle_learn', content: 'the distilled words of this trace' });
  write(fileOf(dist), 'bread, flour and water\n');
  dbMod.sqlite.query("UPDATE trace_log SET distilled_to_id = ?, distilled_at = NULL, created_at = 1 WHERE trace_id = 't'").run(dist);
  expect(plan().distilled).toEqual({ give: [], unsure: [dist] });
});
