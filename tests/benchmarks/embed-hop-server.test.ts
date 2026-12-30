import { afterAll, describe, expect, test } from 'bun:test';
import { RemoteHttpEmbeddings } from '@/vector/embedding-backends.ts';
import { FakeEmbeddings, startHopServer } from '../../benchmarks/embed-hop-server.ts';

const server = startHopServer(new FakeEmbeddings());
afterAll(() => server.stop(true));
const base = `http://127.0.0.1:${server.port}`;

describe('embed hop server (the plugin side of the benchmark)', () => {
  test('arra\'s remote client gets the same vectors over loopback as the in-process call', async () => {
    const texts = ['why is search slow', 'วิธี deploy'];
    const http = await new RemoteHttpEmbeddings({ url: `${base}/embed`, retryDelayMs: 0 }).embed(texts, 'query');
    expect(http).toEqual(await new FakeEmbeddings().embed(texts));
    expect(http[0]).toHaveLength(768);
    expect(http[0]).not.toEqual(http[1]);
  });
  test('health answers, a body without texts is a 400, any other path a 404', async () => {
    expect((await fetch(`${base}/health`)).status).toBe(200);
    expect((await fetch(`${base}/embed`, { method: 'POST', body: '{"input":"x"}' })).status).toBe(400);
    expect((await fetch(`${base}/nope`)).status).toBe(404);
  });
});
