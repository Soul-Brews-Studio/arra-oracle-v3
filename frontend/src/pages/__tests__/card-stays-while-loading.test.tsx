// "Load it again" on a page: the card with the reason stays until there is something to draw, so the keyboard keeps its place for the next try.
import { answers, mount } from './trouble-kit';
import { act, type ReactNode } from 'react';
import { expect, test } from 'bun:test';
import { ActivityBody } from '../../components/activity/ActivityBody';
import { WasmPlugins } from '../../components/plugins/WasmPlugins';
import { TierEditor } from '../memory-tiers/TierEditor';

const PAGES: Array<[string, string, ReactNode]> = [
  ['Activity', '/api/dashboard/summary', <ActivityBody />], ['the WASM modules', '/api/plugins', <WasmPlugins />], ['the memory tiers', '/api/tiers', <TierEditor />],
];

for (const [name, path, page] of PAGES) {
  test(name, async () => {
    for (const other of ['/api/dashboard/activity', '/api/dashboard/growth']) answers[other] = () => Response.json({ data: [] });
    const drawn = await mount(page);
    const before = drawn.text();
    expect(before).toContain('made-up trouble');
    let answer!: (response: Response) => void;
    answers[path] = () => new Promise<Response>((done) => { answer = done; }) as unknown as Response;
    await drawn.press('Load it again');
    expect(drawn.text()).toBe(before.replace('Load it again', 'Loading…'));
    await act(async () => { answer(Response.json({ error: 'made-up trouble' }, { status: 503 })); });
    expect(drawn.text()).toBe(before);
    await drawn.unmount();
  });
}
