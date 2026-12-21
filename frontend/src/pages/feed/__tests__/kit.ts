// The Knowledge Feed tests: a fixture of notes as GET /api/list answers them, a fake server that records every request, a drawn page.
import '../../../components/__tests__/mode-kit';
import { createElement } from 'react';
import { draw } from '../../../components/__tests__/mode-kit';
import type { Document } from '../../../api/oracle';
import { FeedView, type FeedViewProps } from '../FeedView';

export const note = (id: string, type: Document['type'], title: string, over: Partial<Document> = {}): Document => ({
  id, type, content: `# ${title}\n\nBody of ${title}, long enough to be a preview.`, source_file: `ψ/memory/${type}s/2026-12-2${id.length % 10}_${id}.md`,
  concepts: ['trust', 'patterns'], project: 'github.com/acme/notes', ...over,
});

/** Newest first, as the server sends them. */
export const FIXTURE: Document[] = [
  note('b-new', 'learning', 'Newest learning'),
  note('a-mid', 'principle', 'A middle principle', { concepts: ['nothing-is-deleted'] }),
  note('c-old', 'retro', 'Oldest retro'),
];

export const drawFeed = (over: Partial<FeedViewProps> = {}) =>
  draw(createElement(FeedView, { type: 'all', items: FIXTURE, total: 3, status: 'ready', loadingMore: false, onPick: () => {}, onMore: () => {}, ...over }), '/feed');

/** Replace fetch with a server that records each requested URL and answers `pages` in order (each call takes the next). */
export function fakeServer(pages: Array<{ results: Document[]; total: number }>) {
  const asked: URL[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: unknown) => {
    asked.push(new URL(String(input), 'http://studio.test'));
    return Response.json(pages[Math.min(asked.length - 1, pages.length - 1)]);
  }) as unknown as typeof fetch;
  return { asked, restore: () => { globalThis.fetch = real; } };
}
