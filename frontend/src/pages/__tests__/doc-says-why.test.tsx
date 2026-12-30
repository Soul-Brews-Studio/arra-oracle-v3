// A note that could not be loaded: "not found" only for a 404, else the reason. The browser's history can hold a note this space does not show: it is not drawn.
import { answers, mount } from './trouble-kit';
import { expect, test } from 'bun:test';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { DocDetail } from '../DocDetail';

const NOTE = { id: 'made-up', type: 'learning', content: 'A made-up line about tea.', source_file: 'ψ/memory/learnings/tea.md', concepts: [] };
const Go = () => { const go = useNavigate(); return <button type="button" onClick={() => go('/doc/other')}>To another note</button>; };
const open = (from: string) => mount(
  <>
    <Go />
    <Routes>
      <Route path="/feed" element={<Navigate to="/doc/made-up" state={{ doc: NOTE }} />} />
      <Route path="/doc/:id" element={<DocDetail />} />
    </Routes>
  </>, from);
const refused = (error: string, status: number) => () => Response.json({ success: false, error }, { status });

test('the reason, or not found; by its address and from the feed, and without the note the feed handed on', async () => {
  for (const from of ['/doc/made-up', '/feed']) {
    for (const [error, status] of [['made-up trouble', 503], ['tenant token required', 400], ['All spaces refused', 403]] as const) {
      answers['/api/doc/made-up'] = refused(error, status);
      const failing = await open(from);
      expect(failing.text()).toContain(`This document could not be loaded: /api/doc returned ${status}: ${error}`);
      expect(failing.text()).not.toContain('made-up line about tea');
      await failing.unmount();
    }
    answers['/api/doc/made-up'] = refused('Document not found', 404);
    const gone = await open(from);
    expect(gone.text()).toContain('Document not found');
    for (const wrong of ['could not be loaded', 'made-up line about tea']) expect(gone.text()).not.toContain(wrong);
    await gone.unmount();
  }
});

test('a note whose file could not be read says so below it, and "not found" only when it is', async () => {
  answers['/api/doc/made-up'] = () => Response.json(NOTE);
  for (const [status, words] of [[503, 'the file could not be read (503)'], [404, 'local file not found']] as const) {
    answers['/api/file'] = () => new Response('made-up trouble', { status });
    const page = await open('/doc/made-up');
    expect(page.text()).toContain('made-up line about tea');
    expect(page.text()).toContain(`⚠️ ${words}`);
    await page.unmount();
  }
});

test('the note before is not shown under the address of another one', async () => {
  answers['/api/doc/made-up'] = () => Response.json(NOTE);
  const page = await open('/doc/made-up');
  expect(page.text()).toContain('made-up line about tea');
  await page.press('To another note');
  expect(page.text()).toContain('/api/doc returned 503: made-up trouble');
  expect(page.text()).not.toContain('made-up line about tea');
  await page.unmount();
});
