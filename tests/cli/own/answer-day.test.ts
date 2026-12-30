/** The day of a note is the one that stands in it, wherever the clock is: east and west of UTC. */
import { describe, expect, test } from 'bun:test';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

describe.each(['Asia/Bangkok', 'America/Los_Angeles', 'UTC'])('%s', (TZ) => {
  const here = ownArra('day'), env = { TZ };

  test('the day in the name of the file, or in its head', async () => {
    here.put('notes/2026-03-22.md', 'The ladder stands behind the shed.\n');
    here.put('notes/drill.md', '---\ndate: 2026-02-10\n---\nNid has the drill.\n');
    await here.arra(['notes'], { env });
    expect((await here.arra(['where is the ladder'], { env })).out).toContain('~/notes/2026-03-22.md, 22 March');
    expect((await here.arra(['who has the drill'], { env })).out).toContain('~/notes/drill.md, 10 February');
  });

  test('what was told a moment ago has its clock', async () => {
    await here.arra(['remember the wifi is called BaanTalay'], { env });
    const { out } = await here.arra(['what is the wifi called'], { env });
    const clock = () => new Date().toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit' });
    expect(out).toMatch(/you told me today at \d\d:\d\d/);
    expect([clock(), String((Number(clock()) + 23) % 24).padStart(2, '0')]).toContain(/today at (\d\d)/.exec(out)![1]!); // or the hour before, at its very end
  });
});
