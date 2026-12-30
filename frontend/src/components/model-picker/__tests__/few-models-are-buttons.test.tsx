// A handful of models is a row of buttons, one click (Nat 2026-12-21: "ตรงนี้ไม่น่าใช่ drop down"); more than SEGMENT_MAX is the list.
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import './kit';
import { ModelPicker, SEGMENT_MAX } from '../ModelPicker';

const coll = (n: number) => Array.from({ length: n }, (_, i) => ({ key: `m${i}`, label: `m${i}`, count: i }));
const draw = (n: number) => renderToStaticMarkup(<ModelPicker collections={coll(n) as never} value="m0" onChange={() => {}} multi={false} />);

test('two models: buttons, the chosen one checked, no <select>', () => {
  const html = draw(2);
  expect(html).not.toContain('<select');
  expect(html.match(/role="radio"/g)?.length).toBe(2);
  expect(html).toMatch(/aria-checked="true" data-key="m0"/);
});

test(`more than ${SEGMENT_MAX}: the list`, () => {
  expect(draw(SEGMENT_MAX + 1)).toContain('<select');
});
