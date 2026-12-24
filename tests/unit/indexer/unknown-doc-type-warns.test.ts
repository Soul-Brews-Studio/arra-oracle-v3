/**
 * An unrecognised document type must be loud.
 *
 * `parseFrontmatterDocType` falls back to a default when it does not recognise a type, and
 * `src/indexer/storage.ts` then writes that fallback over the row. So a document type that is not
 * in `ORACLE_DOC_TYPES` appears to work when written and is **demoted on the next reindex** — no
 * error, no failed test, just a type that quietly reverts. The document survives; only its
 * classification is lost, which is the hardest kind of loss to notice.
 *
 * The distinction that makes the warning correct: declaring NO type is ordinary and must stay
 * silent; declaring an UNKNOWN type is a mistake and must not.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { parseFrontmatterDocType } from '@/indexer/frontmatter.ts';

const doc = (type?: string) => `---\n${type ? `type: ${type}\n` : ''}title: A document\n---\n\nbody\n`;

let warnings: string[] = [];
const realWarn = console.warn;

beforeEach(() => {
  warnings = [];
  console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')); };
});

afterEach(() => {
  console.warn = realWarn;
});

describe('parseFrontmatterDocType', () => {
  test('a known type is returned unchanged, silently', () => {
    expect(parseFrontmatterDocType(doc('retro'), ['type'], 'learning')).toBe('retro');
    expect(parseFrontmatterDocType(doc('principle'), ['type'], 'learning')).toBe('principle');
    expect(warnings).toEqual([]);
  });

  test('no declared type falls back silently — this is the ordinary case', () => {
    expect(parseFrontmatterDocType(doc(), ['type'], 'learning')).toBe('learning');
    expect(warnings).toEqual([]);
  });

  test('an UNKNOWN declared type still falls back, but says so', () => {
    // e.g. someone adds a `lesson` type to the writer and forgets ORACLE_DOC_TYPES
    const result = parseFrontmatterDocType(doc('lesson'), ['type'], 'learning');
    expect(result).toBe('learning');                       // behaviour unchanged — still safe
    expect(warnings.length).toBe(1);
    expect(warnings[0]).toContain('(6 chars)');
    expect(warnings[0]).not.toContain('lesson');            // the note's own word stays off the console (#3456)
    expect(warnings[0]).toContain('ORACLE_DOC_TYPES');     // names the file to edit
    expect(warnings[0]).toContain('reindex');              // names the consequence
  });

  test('warns once per unknown type, not once per document', () => {
    for (let i = 0; i < 5; i++) parseFrontmatterDocType(doc('zz-seen-often'), ['type'], 'learning');
    // a corpus with thousands of such documents must not produce thousands of lines
    expect(warnings).toHaveLength(1);
  });

  test('a different unknown type gets its own warning', () => {
    // Not a real word: an owner may define any content type in their data dir (a machine with a "bible" type made this red).
    parseFrontmatterDocType(doc('zz-no-such-type'), ['type'], 'learning');
    expect(warnings).toEqual([expect.stringContaining('(15 chars)')]);
  });
});
