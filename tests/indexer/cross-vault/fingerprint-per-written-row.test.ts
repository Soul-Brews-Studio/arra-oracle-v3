import { afterAll, expect, test } from 'bun:test';
import { textFingerprint } from '@/indexer/text-fingerprint.ts';
import { NOTE, noteInTwoVaults, sandbox, sql } from './harness.ts';

test('every row the writer writes gets a fingerprint of its normalised stored text, with its length', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  await noteInTwoVaults(sb);

  const rows = sql<{ id: string; fingerprint: string; chars: number; tenant_id: string }>(sb, 'SELECT d.id, f.fingerprint, f.chars, f.tenant_id FROM oracle_documents d LEFT JOIN oracle_text_fingerprint f ON f.doc_id = d.id');
  expect(rows.length).toBeGreaterThanOrEqual(2);
  const texts = sb.texts();
  for (const row of rows) {
    expect(row.fingerprint).toBe(textFingerprint(texts[row.id]).fingerprint);
    expect(row.chars).toBe(textFingerprint(texts[row.id]).chars);
    expect(row.tenant_id).toBe('default');
  }
  // CRLF, a trailing newline and the composed or decomposed form of a letter do not hide a copy.
  expect(textFingerprint(`${NOTE}\r\n`)).toEqual(textFingerprint(NOTE.replace(/\n/g, '\r\n')));
  expect(textFingerprint('caf\u00e9 au lait, served hot, in a tall glass')).toEqual(textFingerprint('cafe\u0301 au lait, served hot, in a tall glass'));
  expect(textFingerprint('one word differs here, in the middle of it all').fingerprint).not.toBe(textFingerprint('one word differs there, in the middle of it all').fingerprint);
}, 60_000);
