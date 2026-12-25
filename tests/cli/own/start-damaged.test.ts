/** What is broken is said in one plain line, with what to type; that is typed here, and it helps. The notes are files, and none of them is touched. */
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { agentOf } from '@tests/_support/own-agent.ts';
import { ownArra, type OwnArra } from '@tests/_support/own-arra-kit.ts';

async function withNotes(name: string): Promise<OwnArra> {
  const here = ownArra(name);
  here.put('notes/2026-03-05.md', 'The spare key is with Auntie Muai.\n');
  await here.arra(['notes']);
  await here.arra(['remember', 'The well is dry.']);
  return here;
}
/** Everything that would open it: a question, the page, an older command, an agent. (An agent is told at its question: agent-waits.test.ts.) */
const TYPED = [['where is the spare key'], [], ['list']], WAYS = [...TYPED, ['mcp', '~/arra'], ['mcp']];

describe('a damaged index', () => {
  test('is said wherever it is asked, and arra again makes a new one', async () => {
    const here = await withNotes('damaged-index'), index = path.join(here.root, '.arra/oracle.db');
    for (const file of ['oracle.db-wal', 'oracle.db-shm']) fs.rmSync(path.join(here.root, '.arra', file), { force: true });
    fs.writeFileSync(index, `not an index ${'x'.repeat(5000)}`);
    for (const words of [...TYPED, ['mcp', '--all-tools']]) {
      const { code, out, err } = await here.arra(words);
      expect([words, code, err]).toEqual([words, 1, expect.stringMatching(/^My index is damaged\. .*: arra again\n$/)]); // one line
      expect(out.replace('loaded 25 plugins (25 bundled)\n', '')).toBe('');
    }
    expect((await here.arra(['again'])).code).toBe(0);
    expect((await here.arra(['where is the spare key'])).out).toContain('The spare key is with Auntie Muai.');
    expect((await here.arra(['how is the well'])).out).toContain('The well is dry.');
  }, 30_000);
});

describe('settings that cannot be read', () => {
  test('are put aside with the line that is shown, and no other arra is made meanwhile', async () => {
    const here = await withNotes('damaged-settings'), settings = path.join(here.root, '.arra/arra.json');
    fs.writeFileSync(settings, '{ "version": 1, "folders": [');
    for (const words of WAYS) {
      const { code, err } = await here.arra(words);
      expect([words, code]).toEqual([words, 1]);
      expect(err).toBe('I cannot read ~/arra/.arra/arra.json, which says what folders I read. Your notes are files and are not touched.\n'
        + '   Put it aside, then give me your folders again: mv ~/arra/.arra/arra.json ~/arra/.arra/arra.json.old\n');
    }
    expect(fs.existsSync(path.join(here.home, '.arra-oracle-v2'))).toBe(false);
    fs.renameSync(settings, `${settings}.old`);
    await here.arra(['notes']);
    expect((await here.arra(['where is the spare key'])).out).toContain('The spare key is with Auntie Muai.');
    expect((await here.arra(['how is the well'])).out).toContain('The well is dry.');
  }, 30_000);
});

describe('an arra on a disk that is not connected', () => {
  test('is not taken for none: nothing new is made in its place', async () => {
    const here = await withNotes('gone-disk'), disk = path.join(here.home, 'disk');
    fs.renameSync(here.root, disk);
    fs.symlinkSync(disk, here.root);
    expect((await here.arra(['how is the well'])).out).toContain('The well is dry.');
    fs.renameSync(disk, `${disk}-away`);
    for (const words of [...WAYS, ['remember', 'x'], ['notes']]) {
      const { code, err } = await here.arra(words);
      expect([words, code, err]).toEqual([words, 1,
        '~/arra is a link to ~/disk, and that is not there now.\n   If it is on another disk, connect it and type the same once more.\n']);
    }
    expect(fs.readdirSync(here.home).filter((name) => /^\.?arra/.test(name))).toEqual(['arra']);
    fs.renameSync(`${disk}-away`, disk);
    const agent = await agentOf(here, ['~/arra']);
    expect((await agent.call('ask', { question: 'how is the well' })).text).toContain('The well is dry.');
    await agent.end();
  }, 30_000);
});
