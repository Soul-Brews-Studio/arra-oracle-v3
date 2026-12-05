// The Bun port of OpenThai2.0-NLP-Core-Lite: decoding rules, file readers, and (when the model is installed in
// ORACLE_OPENTHAI_DIR) the real model. Parity with the Python package was measured on 417 vault texts: words,
// sentences, clauses and entities identical in all 417 (2026-12-03).
import { expect, test } from 'bun:test';
import { lexiconBits } from '../../src/nlp/openthai/chars.ts';
import { bioEntities, bioViterbi, sentenceStarts } from '../../src/nlp/openthai/decode.ts';
import { OpenThai, openThaiDir, openThaiInstalled } from '../../src/nlp/openthai/index.ts';
import { isSpace, u16Offsets } from '../../src/nlp/openthai/text.ts';
import { readNpy } from '../../src/nlp/openthai/zip.ts';
import { linkableEntities, withoutTitle } from '../../src/nlp/thai-entities.ts';

test('BIO decoding never starts an entity with I-, and joins B-X I-X', () => {
  const labels = ['O', 'B-LOC', 'I-LOC'];
  // the raw argmax would be I-LOC first: not allowed
  const logits = Float32Array.from([0, 0, 5, 0, 0, 5, 5, 0, 0]);
  const tags = bioViterbi(logits, 3, labels);
  expect(labels[tags[0]]).not.toBe('I-LOC');
  expect(bioEntities([[0, 2], [2, 4], [4, 6]], [1, 2, 0], labels)).toEqual([[0, 4, 'LOC']]);
});

test('a sentence longer than the cap is cut where the clause score is highest', () => {
  const sent = Float64Array.from([Infinity, -5, -5, -5, -5, -5, -5, -5]);
  const edu = Float64Array.from([Infinity, 0, 0, 0, 3, 0, 0, 0]);
  expect(sentenceStarts(sent, edu, -0.75, 0.25, 4).sents).toEqual([0, 4]);
});

test('dictionary bits mark starts, ends and inside of every dictionary word', () => {
  const cps = [...'กขค'].map((c) => c.codePointAt(0)!);
  const bits = lexiconBits(cps, new Map([[3, new Set(['กขค'])]]));
  expect(bits[0] & (1 << 1)).toBeTruthy();       // a 3-letter word starts here
  expect(bits[2] & (1 << 7)).toBeTruthy();       // ... ends here
  expect(bits[1] & (1 << 12)).toBeTruthy();      // ... covers the middle
});

test('Python whitespace and UTF-16 offsets', () => {
  expect(isSpace(0x1c)).toBe(true);
  expect(isSpace(0xfeff)).toBe(false);
  expect([...u16Offsets([0x41, 0x1f600, 0x42])]).toEqual([0, 1, 3, 4]);
});

test('a name is linked with and without its title', () => {
  expect(withoutTitle('จังหวัดเชียงใหม่')).toBe('เชียงใหม่');
  expect(withoutTitle('นางสาวสมใจ')).toBe('สมใจ');
  expect(withoutTitle('เชียงใหม่')).toBeNull();
});

test('npy reader', () => {
  const header = "{'descr': '|u1', 'fortran_order': False, 'shape': (3,), }".padEnd(117, ' ') + '\n';
  const bytes = new Uint8Array([0x93, ...new TextEncoder().encode('NUMPY'), 1, 0, header.length, 0, ...new TextEncoder().encode(header), 7, 8, 9]);
  expect(readNpy(bytes)).toEqual({ shape: [3], data: new Uint8Array([7, 8, 9]) });
});

test.skipIf(!openThaiInstalled())('the real model: words, sentences and entities of a Thai text', async () => {
  const nlp = await OpenThai.load(openThaiDir());
  const [doc] = await nlp.analyze(['กรมอุตุนิยมวิทยาประกาศเตือนฝนตกหนักในจังหวัดเชียงใหม่ วันนี้เราทำโปรเจกต์ใหม่'], { sentences: true, ner: true });
  expect(doc.words.map((w) => w.text)).toContain('โปรเจกต์');
  // the head keeps the title inside the name; linkableEntities adds the bare name too
  expect(doc.entities).toContainEqual(expect.objectContaining({ text: 'จังหวัดเชียงใหม่', label: 'LOCATION' }));
  expect(linkableEntities(doc.entities).map((e) => e.text)).toEqual(['กรมอุตุนิยมวิทยา', 'จังหวัดเชียงใหม่', 'เชียงใหม่']);
  expect(doc.sentences.length).toBeGreaterThanOrEqual(1);
});

test.skipIf(!openThaiInstalled())('on its own thread the model gives the same answer as in this one', async () => {
  const { getOpenThai, resetOpenThaiForTests } = await import('../../src/nlp/openthai/index.ts');
  resetOpenThaiForTests();
  const text = ['ฝนตกหนักในจังหวัดเชียงใหม่ ถนนหลายสายมีน้ำท่วมขัง'];
  const threaded = await (await getOpenThai())!.analyze(text, { sentences: true, ner: true });
  const local = await (await OpenThai.load(openThaiDir())).analyze(text, { sentences: true, ner: true });
  expect(threaded).toEqual(local);
});
