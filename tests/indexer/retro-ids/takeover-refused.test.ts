import { afterAll, expect, test } from 'bun:test';
import { BODY, sandbox } from '@tests/indexer/retro-ids/harness.ts';

// A learning whose frontmatter `id:` is copied into another vault gets the same id with no path in it.
const learning = (what: string) => `---\nid: learning_shared_note\n---\n# Shared\n\nThe ${what} vault wrote this learning text, long enough to be stored as a document.\n`;
const LEARNING = 'ψ/memory/learnings/shared.md';

test('an id that belongs to another source_file is refused and counted, and the existing row stays unchanged', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  sb.write(sb.vaults, `github.com/Acme/one/${LEARNING}`, learning('first'));
  await sb.index(sb.vaults);
  const before = { rows: sb.rows(), texts: sb.texts() };
  expect(before.rows.some((r) => r.id === 'learning_shared_note')).toBe(true);

  const other = `${sb.vaults}-other`; // a second run over another root holding only the copy
  sb.write(other, `github.com/Acme/two/${LEARNING}`, learning('second'));
  const warnings: string[] = [];
  const warn = console.warn;
  console.warn = (...a: unknown[]) => { warnings.push(a.join(' ')); };
  try { await sb.index(other, { append: true }); } finally { console.warn = warn; }

  const row = sb.rows().find((r) => r.id === 'learning_shared_note')!;
  expect(row.source_file).toBe(`github.com/Acme/one/${LEARNING}`);
  expect(row.project).toBe('github.com/acme/one');
  expect(sb.texts().learning_shared_note).toBe(before.texts.learning_shared_note);
  expect(sb.texts().learning_shared_note).toContain('The first vault');
  // one warning line, with the count
  const lines = warnings.filter((w) => w.includes('id takeover refused'));
  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain('1 document(s) skipped');
  void BODY;
}, 60_000);
