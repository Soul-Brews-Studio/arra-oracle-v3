import { describe, expect, test } from 'bun:test';
import { parseHopArgs } from '../../benchmarks/embed-hop-metrics.ts';

describe('embed-http-vs-inprocess arguments', () => {
  test('defaults: 200 texts, 10 warm-up calls, no upstream', () => {
    expect(parseHopArgs([])).toEqual({ texts: 200, warmup: 10, upstream: undefined, model: undefined, out: 'benchmarks/out/embed-http-vs-inprocess.json' });
  });
  test('an upstream keeps its model and loses a trailing slash', () => {
    const o = parseHopArgs(['--upstream', 'http://127.0.0.1:1/', '--model', 'm', '--texts', '5', '--warmup', '0']);
    expect([o.upstream, o.model, o.texts, o.warmup]).toEqual(['http://127.0.0.1:1', 'm', 5, 0]);
  });
  test('an upstream without a model, a bad number or a bare word is an error', () => {
    expect(() => parseHopArgs(['--upstream', 'http://x'])).toThrow(/--model/);
    expect(() => parseHopArgs(['--texts', '0'])).toThrow(/--texts/);
    expect(() => parseHopArgs(['oops'])).toThrow(/unexpected/);
  });
});
