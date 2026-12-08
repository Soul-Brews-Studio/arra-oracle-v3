// Ported from the retired tests/frontend/pages/learn-*.test.ts (concepts, pattern, summary,
// form-from-entry, load), plus the list filter this port adds.
import { describe, expect, test } from 'bun:test';
import type { LearnEntry } from '../../../api/learn';
import { notePayload, conceptsFromInput, filterEntries, formFromEntry, learnPayload, learnSummary, loadLearnEntries, patternFromForm } from '../learnModel';

const entry = (over: Partial<LearnEntry> = {}): LearnEntry => ({ id: 'id', title: 'Title', content: 'Body', concepts: ['a', 'b'], sourceFile: 'id.md', createdAt: 1, updatedAt: 2, ...over });

describe('conceptsFromInput', () => {
  test('trims comma-separated concepts and drops empties', () => {
    expect(conceptsFromInput(' learn, ui ,, oracle ')).toEqual(['learn', 'ui', 'oracle']);
  });
});

describe('learn form payload', () => {
  test('combines title and content into the learn pattern payload', () => {
    const form = { title: 'Title', content: 'Body', concepts: 'one, two' };
    expect(patternFromForm(form)).toBe('Title\n\nBody');
    expect(learnPayload(form)).toEqual({ pattern: 'Title\n\nBody', concepts: ['one', 'two'], source: 'Oracle Learn UI' });
  });

  test('falls back to whichever of title/content is present', () => {
    expect(patternFromForm({ title: ' ', content: 'Only body', concepts: '' })).toBe('Only body');
    expect(patternFromForm({ title: '', content: '', concepts: 'x' })).toBe('');
  });
});

describe('learnSummary', () => {
  test('describes loading, saving, error, empty, and populated states', () => {
    expect(learnSummary('loading', 0)).toContain('/api/v1/learn');
    expect(learnSummary('saving', 1)).toBe('Saving learn entry…');
    expect(learnSummary('error', 0)).toBe('Learn entries could not be loaded.');
    expect(learnSummary('ready', 0)).toBe('No learn entries yet.');
    expect(learnSummary('ready', 1)).toBe('1 active learn entry.');
    expect(learnSummary('ready', 2)).toBe('2 active learn entries.');
  });
});

describe('formFromEntry', () => {
  test('preloads edit form fields from a learn entry', () => {
    expect(formFromEntry(entry())).toEqual({ title: 'Title', content: 'Body', concepts: 'a, b' });
  });
});

describe('loadLearnEntries', () => {
  test('returns learn list items from the API client', async () => {
    const items = [entry({ id: 'learning-1' })];
    await expect(loadLearnEntries({ learn: async () => ({ items, total: 1 }) })).resolves.toBe(items);
  });
});

describe('filterEntries', () => {
  test('matches title, content and concepts case-insensitively', () => {
    const rows = [entry({ id: '1', title: 'Alpha' }), entry({ id: '2', content: 'beta notes' }), entry({ id: '3', concepts: ['Gamma'] })];
    expect(filterEntries(rows, '').map((row) => row.id)).toEqual(['1', '2', '3']);
    expect(filterEntries(rows, 'ALPHA').map((row) => row.id)).toEqual(['1']);
    expect(filterEntries(rows, 'beta').map((row) => row.id)).toEqual(['2']);
    expect(filterEntries(rows, 'gam').map((row) => row.id)).toEqual(['3']);
  });
});

describe('notePayload (the New note / Edit panel)', () => {
  test('is the learn payload plus the tier the note is written on', () => {
    expect(notePayload({ title: 'T', content: 'B', concepts: 'a, b' }, 'dream')).toEqual({ pattern: 'T\n\nB', concepts: ['a', 'b'], source: 'Oracle Learn UI', tier: 'dream' });
  });
});
