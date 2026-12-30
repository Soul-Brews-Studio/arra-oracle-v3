// Pure form helpers for the Learn page (ported from the retired LearnPage.tsx exports).
import type { LearnEntry, LearnMutationPayload } from '../../api/learn';

export interface LearnFormState {
  title: string;
  content: string;
  concepts: string;
}

export const emptyLearnForm: LearnFormState = { title: '', content: '', concepts: '' };

export function conceptsFromInput(value: string): string[] {
  return value.split(',').map((concept) => concept.trim()).filter(Boolean);
}

export function patternFromForm(form: LearnFormState): string {
  const title = (form.title ?? '').trim();
  const content = (form.content ?? '').trim();
  if (title && content) return `${title}\n\n${content}`;
  return title || content;
}

export function learnPayload(form: LearnFormState): LearnMutationPayload {
  return { pattern: patternFromForm(form), concepts: conceptsFromInput(form.concepts), source: 'Oracle Learn UI' };
}

/** The New note / Edit panel's body for POST /api/learn and PUT /api/learn/:id: the form, written onto `tier`. */
export function notePayload(form: LearnFormState, tier: string): LearnMutationPayload {
  return { ...learnPayload(form), tier };
}

export function formFromEntry(entry: LearnEntry): LearnFormState {
  // A note stored through host.documents.put (a book passage) may have no title: the form must still open (/memory crashed).
  return { title: entry.title ?? '', content: entry.content ?? '', concepts: (entry.concepts ?? []).join(', ') };
}
