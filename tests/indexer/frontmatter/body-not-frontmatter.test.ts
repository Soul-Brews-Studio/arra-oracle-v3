/** #3026: YAML frontmatter is metadata — it must not be indexed as document content. */
import { describe, expect, test } from 'bun:test';
import { indexableBody } from '../../../src/indexer/frontmatter.ts';

const NOTE = '---\ntitle: "Deploy"\ntags: [ops, rollback]\ncreated: 2026-08-13\n---\n\n# Real Heading\nbody text';

describe('indexableBody', () => {
  test('drops a well-formed frontmatter block', () => {
    expect(indexableBody(NOTE)).toBe('# Real Heading\nbody text');
  });
  test('handles CRLF files', () => {
    expect(indexableBody(NOTE.replaceAll('\n', '\r\n'))).toBe('# Real Heading\r\nbody text');
  });
  test('leaves an unterminated leading `---` (a horizontal rule) alone', () => {
    expect(indexableBody('---\nnot frontmatter, just a rule')).toBe('---\nnot frontmatter, just a rule');
  });
  test('a frontmatter-only file keeps its raw text instead of indexing nothing', () => {
    expect(indexableBody('---\ntitle: x\n---\n')).toBe('---\ntitle: x\n---\n');
  });
  test('a closing fence must be a whole line', () => {
    expect(indexableBody('---\na: 1\n---x\nrest')).toBe('---\na: 1\n---x\nrest');
  });
});
