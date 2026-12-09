/** Paper S1/D1: "Main" above the work sections, "System" above plugins/settings; an unknown (plugin) section stays under Main. */
import './env';
import { expect, test } from 'bun:test';
import { groupNodes } from '../groups';

const node = (key: string) => ({ key, label: key, children: [{ key: `${key}/0`, label: key, path: `/${key}` }] });

test('work sections are Main, plugins and settings are System, order kept', () => {
  const g = groupNodes(['overview', 'search', 'plugins', 'memory', 'settings'].map(node));
  expect(g.map((x) => x.group)).toEqual(['main', 'system']);
  expect(g[0].nodes.map((n) => n.key)).toEqual(['overview', 'search', 'memory']);
  expect(g[1].nodes.map((n) => n.key)).toEqual(['plugins', 'settings']);
});

test("a plugin's own section goes under Main, never hidden", () => {
  expect(groupNodes([node('forum')])[0]).toEqual({ group: 'main', nodes: [node('forum')] });
});

test('no system sections: no System title', () => {
  expect(groupNodes([node('overview')]).map((x) => x.group)).toEqual(['main']);
});
