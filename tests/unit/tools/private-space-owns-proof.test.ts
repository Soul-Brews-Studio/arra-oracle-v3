// privateSpaceOwns, where the file is there and a run for a private space read it: a caller's row on it counts when it is made of the file, or
// when a person gave the file back. A row pointed at the path, or one the owner posted there, is no proof.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, dbMod, repoRoot } from '@tests/_support/move-notes-kit.ts';
import { giveBack } from '@/cli/notes/give-back.ts';
import { refreshClosed } from '@/indexer/closed-notes.ts';
import { fileOfAnotherSpace, privateSpaceOwns } from '@/tools/file-owner.ts';

const { sqlite } = dbMod, L = 'ψ/memory/learnings';
beforeEach(clear);
const put = (name: string, text: string) => { const at = path.join(repoRoot, L, `${name}.md`); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, text); return `${L}/${name}.md`; };
function row(id: string, space: string, by: string, file: string, text: string, type = 'learning') {
  sqlite.query("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by) VALUES (?, ?, ?, ?, '[]', 1, 1, 1, ?)").run(id, space, type, file, by);
  sqlite.query("INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, '')").run(id, text);
}
const shut = (file: string, caller: string) => [privateSpaceOwns, fileOfAnotherSpace].map((ask) => ask(sqlite, file, path.join(repoRoot, file), [repoRoot], caller));

test.each(['default', 'acme'])('%s: a row with the words of the file, or its id in the head, keeps the note; one pointed there does not', (space) => {
  for (const [name, head, words, open] of [['words', '', 'the lantern text', true], ['head', '---\narra_id: learning_head\n---\n', 'words from before an edit', true], ['pointed', '', 'something else', false]] as const) {
    const file = put(name, `${head}the lantern text\n`);
    row(`learning_${name}`, space, 'oracle_learn', file, words);
    expect([name, shut(file, space)]).toEqual([name, [false, false]]); // no run for relic read it
    row(`relic:learning_${name}`, 'relic', 'indexer', file, 'the lantern text');
    expect([name, shut(file, space), privateSpaceOwns(sqlite, file, path.join(repoRoot, file), [repoRoot], undefined)]).toEqual([name, [!open, !open], !open]);
    expect([name, privateSpaceOwns(sqlite, file, null, [repoRoot], space)]).toEqual([name, false]); // no file: nothing to open
  }
});

test("a private tool's row on the file: neither the order, nor the words, nor the row of a run, nor the id in the head keeps it for default", () => {
  const cases: Array<[what: string, first: string, theirs: string, by: string, id: string, shut: boolean]> = [
    ['default had it first', 'default', 'a remark on the lantern', 'indexer', 'learning_ψ/memory/learnings/keep0', true],
    ['the private note, edited by hand, that a run for default read afterwards', 'relic', 'words from before an edit', 'indexer', 'learning_ψ/memory/learnings/keep1', true],
    ['a tool of default has its words', 'relic', 'a remark on the lantern', 'oracle_learn', 'learning_keep2', true],
    ['a tool of default wrote it: the id is in the head', 'relic', 'a remark on the lantern', 'oracle_learn', 'learning_keep3', true],
    ['the private note, and a row of a run for default from before', 'default', 'the lantern text', 'indexer', 'learning_ψ/memory/learnings/keep4', true],
  ];
  for (const [i, [what, first, theirs, by, id, isShut]] of cases.entries()) {
    const file = put(`keep${i}`, `${what.endsWith('in the head') ? `---\narra_id: ${id}\n---\n` : ''}the lantern text\n`);
    if (by === 'oracle_learn') sqlite.query("INSERT INTO learn_log (document_id, tenant_id, created_at) VALUES (?, 'default', 1)").run(id);
    const mine = () => row(id, 'default', by, file, 'the lantern text'), relic = () => row(`plugin-note-${i}`, 'relic', 'plugin:x', file, theirs);
    if (first === 'default') { mine(); relic(); } else { relic(); mine(); }
    refreshClosed(sqlite, repoRoot);
    expect([what, shut(file, 'default')]).toEqual([what, [isShut, isShut]]);
  }
});

test("a document the owner posted on the path is no proof either, and says of no file whose it is", () => {
  const file = put('posted', 'the lantern text\n');
  row('doc_posted', 'default', 'import-obsidian:owner', file, 'a stored text', 'doc'); row('relic:learning_posted', 'relic', 'indexer', file, 'the lantern text');
  expect(shut(file, 'default')).toEqual([true, true]);
});

test('a file given back is open to default through this rule too, to no other space, and closes when it is taken back', () => {
  const file = put('given', 'the lantern text\n');
  row('learning_given', 'default', 'oracle_learn', file, 'words from before an edit'); row('learning_given-acme', 'acme', 'oracle_learn', file, 'pointed here');
  row('relic:learning_given', 'relic', 'indexer', file, 'the lantern text');
  refreshClosed(sqlite, repoRoot);
  expect(shut(file, 'default')).toEqual([true, true]);
  giveBack(sqlite, { root: repoRoot, file, by: 'ann', apply: true });
  expect([shut(file, 'default'), privateSpaceOwns(sqlite, file, path.join(repoRoot, file), [repoRoot], undefined), shut(file, 'acme')]).toEqual([[false, false], false, [true, true]]);
  giveBack(sqlite, { root: repoRoot, file, by: 'ann', apply: true, undo: true });
  expect(shut(file, 'default')).toEqual([true, true]);
});
