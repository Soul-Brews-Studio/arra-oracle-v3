// Ported from the retired tests/frontend/pages/learn-*.test.ts (concepts, pattern, form-from-entry).
import { describe, expect, test } from 'bun:test';
import type { LearnEntry } from '../../../api/learn';
import { notePayload, conceptsFromInput, formFromEntry, learnPayload, patternFromForm } from '../learnModel';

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

describe('formFromEntry', () => {
  test('preloads edit form fields from a learn entry', () => {
    expect(formFromEntry(entry())).toEqual({ title: 'Title', content: 'Body', concepts: 'a, b' });
  });
});

describe('notePayload (the New note / Edit panel)', () => {
  test('is the learn payload plus the tier the note is written on', () => {
    expect(notePayload({ title: 'T', content: 'B', concepts: 'a, b' }, 'dream')).toEqual({ pattern: 'T\n\nB', concepts: ['a', 'b'], source: 'Oracle Learn UI', tier: 'dream' });
  });
});
