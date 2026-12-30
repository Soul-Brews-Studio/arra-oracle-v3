// A tool description reaches every agent (#3432): characters no person sees are refused; Thai, tabs and newlines are not.
import { expect, test } from 'bun:test';
import { toolShapeProblem } from '@/tiers/tools.ts';

const problem = (description: string) => toolShapeProblem({ verb: 'decide', description });

test('invisible characters are refused', () => {
  for (const code of [0x200b, 0x200d, 0x202e, 0x2066, 0xfeff, 0x00ad, 0x2028, 0x0085, 0x3164, 0xe0041, 0xe000, 0x000d]) {
    expect([code.toString(16), problem(`keep${String.fromCodePoint(code)}it`)]).toEqual([code.toString(16), expect.stringContaining('tool.description')]);
  }
});

test('ordinary text passes', () => {
  for (const text of ['จำไว้ เมื่อมีคนขอให้จำ', 'line one\n\tline two', 'Keep it ⚠️']) expect(problem(text)).toBeNull();
});
