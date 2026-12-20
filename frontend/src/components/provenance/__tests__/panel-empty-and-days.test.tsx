import { expect, test } from 'bun:test';
import '../../../pages/content-types/__tests__/kit';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProvenanceView, TypeFields } from '../ProvenancePanel';
import type { Provenance } from '../../../api/content-types';

const DAY = 86_400_000;
const empty: Provenance = {
  id: 'x', type: 'decision', said_by: null, posted_by: null, ingested_by: null, machine: null, room: null, project: null, said_at: null, ingested_at: null,
  source_kind: null, source_ref: null, veracity: null, valid_from: null, valid_to: null, fields: {},
};

test('every row is drawn, and a null value shows a dash', () => {
  const html = renderToStaticMarkup(<ProvenanceView p={empty} />);
  for (const label of ['Said by', 'Posted by', 'Ingested by', 'Room', 'Project', 'Machine', 'Said', 'Ingested', 'Ref', 'File']) expect(html).toContain(`>${label}</dt>`);
  expect(html.match(/>—</g)?.length).toBeGreaterThanOrEqual(10);
  expect(html).not.toContain('later');
  expect(html).not.toContain('>open<');
});

test('ingested after said shows "N days later", and a URL ref gets an open link', () => {
  const said = Date.UTC(2026, 11, 1);
  const html = renderToStaticMarkup(<ProvenanceView p={{ ...empty, said_at: said, ingested_at: said + 3 * DAY + 1000, source_ref: 'https://example.com/a', source_kind: 'url', veracity: 'confirmed' }} />);
  expect(html).toContain('3 days later');
  expect(html).toContain('href="https://example.com/a"');
  expect(html).toContain('confirmed');
});

test('the type fields list names the type and keeps an empty value as a dash', () => {
  const html = renderToStaticMarkup(<TypeFields p={{ ...empty, fields: { status: 'accepted', decided_by: null } }} />);
  expect(html).toContain('DECISION FIELDS');
  expect(html).toContain('accepted');
  expect(html).toContain('>—<');
});
