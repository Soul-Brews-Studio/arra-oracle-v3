/** GitHub topic search answers from memory for an hour (no request), searches again after it, and waits a minute after a failure. */
import { afterAll, expect, test } from 'bun:test';
import { searchPluginTopics, TOPIC_TTL_MS, TOPICS } from '@/catalog/topic-search.ts';
import { fakeGithub, repo, searchReply } from '@tests/http/plugins/topic-fixture.ts';

let down = false;
const ok = searchReply({ 'arra-plugin': [repo('octo/one', ['arra-plugin'])] });
const github = fakeGithub((url) => (down ? new Response('nope', { status: 500 }) : ok(url)));
afterAll(() => github.restore());

test('inside the hour: cache, no request; after it: searched again', async () => {
  github.flag(true);
  const t0 = 10_000_000;
  expect((await searchPluginTopics({ now: t0 })).from).toBe('network');
  expect(github.calls).toHaveLength(TOPICS.length);
  for (const later of [1, 60_000, TOPIC_TTL_MS - 1]) {
    const hit = await searchPluginTopics({ now: t0 + later });
    expect(hit.from).toBe('cache');
    expect(hit.entries.map((e) => e.name)).toEqual(['one']);
  }
  expect(github.calls).toHaveLength(TOPICS.length);
  expect((await searchPluginTopics({ now: t0 + TOPIC_TTL_MS + 1 })).from).toBe('network');
  expect(github.calls).toHaveLength(2 * TOPICS.length);
});

test('a failed search is not repeated for a minute', async () => {
  github.flag(true);
  down = true;
  const t0 = 50_000_000;
  expect((await searchPluginTopics({ now: t0 })).warnings[0]).toContain('HTTP 500');
  const calls = github.calls.length;
  const again = await searchPluginTopics({ now: t0 + 30_000 });
  expect(again.warnings[0]).toContain('just failed');
  expect(github.calls).toHaveLength(calls);
});
