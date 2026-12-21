/**
 * A stubbed GitHub search for the topic-* tests (#3126 Part C): globalThis.fetch answers api.github.com requests from
 * `reply` (counting them) and passes every other URL (the fake static index) to the real fetch. ORACLE_PLUGIN_TOPIC_SEARCH
 * and GITHUB_TOKEN are set or cleared per test and put back by `restore()`.
 */
import { forgetTopicMemo } from '@/catalog/topic-search.ts';

export const repo = (fullName: string, topics: string[], description = '') =>
  ({ full_name: fullName, name: fullName.split('/')[1], description, topics, archived: false });

export function fakeGithub(reply: (url: URL) => Response | Promise<Response>) {
  const real = globalThis.fetch;
  const calls: { url: string; auth: string | null }[] = [];
  const before = { flag: process.env.ORACLE_PLUGIN_TOPIC_SEARCH, token: process.env.GITHUB_TOKEN };
  const stub = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname !== 'api.github.com') return real(input, init);
    calls.push({ url: url.href, auth: new Headers(init?.headers).get('authorization') });
    return reply(url);
  }) as typeof fetch;
  globalThis.fetch = stub;
  forgetTopicMemo();
  return {
    calls,
    flag(on: boolean) { if (on) process.env.ORACLE_PLUGIN_TOPIC_SEARCH = '1'; else delete process.env.ORACLE_PLUGIN_TOPIC_SEARCH; forgetTopicMemo(); },
    restore() {
      globalThis.fetch = real;
      for (const [key, value] of [['ORACLE_PLUGIN_TOPIC_SEARCH', before.flag], ['GITHUB_TOKEN', before.token]] as const) {
        if (value === undefined) delete process.env[key]; else process.env[key] = value;
      }
      forgetTopicMemo();
    },
  };
}

/** One search answer per topic: `byTopic[topic]` is the items list. */
export const searchReply = (byTopic: Record<string, unknown[]>) => (url: URL) => {
  const topic = (url.searchParams.get('q') ?? '').replace(/^topic:/, '');
  return Response.json({ total_count: (byTopic[topic] ?? []).length, items: byTopic[topic] ?? [] });
};
