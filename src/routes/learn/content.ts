import { dateSlug } from '@/learn/markdown.ts';
import { slugifyTitle } from '@/util/slug.ts';

export type LearnConceptInput = string[] | string | undefined;

function cleanConcepts(values: unknown[]): string[] {
  return values.map(String).map((c) => c.trim()).filter(Boolean);
}

export function conceptsFrom(value: LearnConceptInput): string[] {
  if (Array.isArray(value)) return cleanConcepts(value);
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return cleanConcepts(parsed);
    } catch {}
    return value.split(',').map((c) => c.trim()).filter(Boolean);
  }
  return [];
}

/**
 * Same rule as `learningSlug`, minus the throw: `crud.ts` has already rejected an empty
 * pattern with a 400 by the time this runs, so a fallback is the right shape here.
 */
export function slugFor(pattern: string): string {
  return slugifyTitle(String(pattern).trim(), 50) || 'learning';
}

/** `id`: of the note this becomes the file of. A private space's file name does not say it, and an index built from the files alone needs it. */
export function learningContent(pattern: string, concepts: string[], source?: string, tier?: string, id?: string, createdAt = new Date()): string {
  const cleanPattern = String(pattern).trim();
  const title = oneLine(cleanPattern.split('\n')[0]).slice(0, 80) || 'Untitled learning';
  const sourceValue = yamlScalar(oneLine(source || 'Oracle Learn'));
  const tags = yamlList(concepts);
  const today = dateSlug(createdAt);
  return [
    '---',
    `title: ${yamlScalar(title)}`,
    `tags: ${tags}`,
    `created: ${today}`,
    `source: ${sourceValue}`,
    ...(tier ? [`tier: ${tier}`] : []),
    ...(id ? [`arra_id: ${yamlScalar(id)}`] : []),
    '---',
    '',
    `# ${title}`,
    '',
    cleanPattern,
    '',
    '---',
    '*Added via Oracle Learn*',
    '',
  ].join('\n');
}

function yamlList(values: string[]): string {
  const clean = values.map((value) => oneLine(value).replace(/[:,[\]]/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
  return clean.length > 0 ? `[${clean.join(', ')}]` : '[]';
}

function oneLine(value: string): string {
  return String(value ?? '').replace(/\r\n?/g, '\n').split('\n').map((part) => part.trim()).filter(Boolean).join(' ');
}

function yamlScalar(value: string): string {
  return /^[A-Za-z0-9][A-Za-z0-9._/@+-]*(?: [A-Za-z0-9._/@+-]+)*$/.test(value) ? value : JSON.stringify(value);
}
