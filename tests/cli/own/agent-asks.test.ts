/** A person's agent (Claude and others) asks the memory: it gets whole notes, each with its day and whose it is, so that it can tell the newer fact from the older one. */
import { agentOf, type Agent } from '@tests/_support/own-agent.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

const here = ownArra('agent-asks');
let agent: Agent;
here.put('notes/2026-03-22.md', 'The wifi at the beach house is BaanTalay, password mangosteen88.\n');
here.put('notes/2026-04-08.md', 'Parking at work: spot 12, in front of building A.\n');
here.put('notes/2026-08-04.md', 'Parking at work moved: spot 40, behind building B.\n');
here.put('notes/2026-05-01 long.md', `# The trip\n\n${'We packed the tent and the stove and a lamp for the evening. '.repeat(30)}\n\nThe ferry back leaves at five.\n`);
beforeAll(async () => { await here.arra(['notes']); agent = await agentOf(here); });
afterAll(async () => { await agent.end(); });

describe('an agent of the person', () => {
  test('is told what this is, and has four tools', async () => {
    expect(agent.hello).toContain('This is the memory of the user: 4 notes now');
    expect((await agent.tools()).map((tool) => tool.name)).toEqual(['ask', 'remember', 'forget', 'read']);
  });

  test('gets the words of a note, its day, and that it is a file of the user', async () => {
    const { text, wrong } = await agent.call('ask', { question: 'wifi password at the beach house' });
    expect(wrong).toBe(false);
    expect(text).toContain('The wifi at the beach house is BaanTalay, password mangosteen88.');
    expect(text).toContain('[1] 2026-03-22, from a file of the user: ~/notes/2026-03-22.md\n');
  });

  test('gets the newer and the older note, both with their days, and is told which is which', async () => {
    const { text } = await agent.call('ask', { question: 'parking at work' });
    expect(text).toContain('[1] 2026-08-04, from a file of the user');
    expect(text).toContain('[2] 2026-04-08, older than [1] and perhaps about the same thing, from a file of the user');
    expect(text.indexOf('spot 40')).toBeLessThan(text.indexOf('spot 12'));
  });

  test('reads the whole file of a note that came in pieces', async () => {
    const { text } = await agent.call('ask', { question: 'tent stove lamp', many: 1 }), [, file] = /: (~\/.+)$/m.exec(text)!;
    expect(file).toBe('~/notes/2026-05-01 long.md');
    const { text: whole } = await agent.call('read', { file });
    expect(whole).toContain('# The trip');
    expect(whole).toContain('The ferry back leaves at five.');
  });

  test('finds what was written into a folder while it was open', async () => {
    here.put('notes/2026-12-20.md', 'The bakery on Station Road is closed on Mondays.\n');
    expect((await agent.call('ask', { question: 'bakery closed' })).text).toContain('closed on Mondays');
  });

  test('reads no file that is no note of this memory', async () => {
    here.put('secret.txt', 'The number of the account.\n');
    for (const file of ['~/secret.txt', '~/notes/../secret.txt', '/etc/hosts', '~/notes']) {
      expect(await agent.call('read', { file })).toEqual({ text: `I know no note ${file}. \`ask\` names the file of each.`, wrong: true });
    }
  });

  test('is told in words when a call makes no sense', async () => {
    expect(await agent.call('ask')).toEqual({ text: '`question` is missing.', wrong: true });
    expect(await agent.call('search', { query: 'x' })).toMatchObject({ wrong: true, text: expect.stringContaining('I have: ask, remember, forget, read') });
  });
});

test('nothing asked the server of this machine', () => { expect(here.refused().filter((one) => !one.includes('/ping'))).toEqual([]); });
