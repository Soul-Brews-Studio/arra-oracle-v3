import fs from 'fs';
import path from 'path';
import { createHash } from 'node:crypto';
import { slugifyTitle } from '../util/slug.ts';

export interface LearningMarkdownOptions {
  id: string;
  pattern: string;
  title: string;
  concepts: string[];
  createdAt: Date;
  source?: string;
  project?: string | null;
  footer?: string;
  type?: string;
  /** Memory tier key, written as `tier:` (src/tiers/). The caller has checked it names a tier. */
  tier?: string;
  /** Further frontmatter lines (provenance and a content type's own fields, src/content-types/learn.ts), already formatted. */
  extra?: Array<[string, string]>;
}

export function learningContentHash(pattern: string): string {
  return `sha256:${createHash('sha256').update(pattern, 'utf8').digest('hex')}`;
}

export function normalizeLearningPattern(pattern: unknown): string {
  if (typeof pattern !== 'string') throw new TypeError('pattern is required');
  const normalized = pattern.replace(/\0/g, '').trim();
  if (!normalized) throw new TypeError('pattern is required');
  return normalized;
}

/**
 * The learning filename's title half. Unicode-preserving since the slug rule moved to
 * `src/util/slug.ts` — a Thai pattern used to slug to nothing, and a mixed one kept only
 * its stray Latin token. `'learning'` remains the fallback for input with no letters or
 * digits at all (`'!!!'`), because `uniqueTail` already stops two of those colliding.
 */
export function learningSlug(pattern: string): string {
  return slugifyTitle(normalizeLearningPattern(pattern), 50) || 'learning';
}

/**
 * First free `<date>_<slug>[-N]` in `dir`. Bounded so a pathological directory
 * cannot spin the caller; past the cap we fall back to a timestamp, which is
 * always unique — losing the learning is never an acceptable outcome. (#2819)
 */
export function uniqueTail(dir: string, dateStr: string, slug: string, max = 500): string {
  for (let suffix = 1; suffix <= max; suffix += 1) {
    const tail = suffix === 1 ? slug : `${slug}-${suffix}`;
    if (!fs.existsSync(path.join(dir, `${dateStr}_${tail}.md`))) return tail;
  }
  return `${slug}-${Date.now()}`;
}

export function dateSlug(date: Date): string {
  assertValidDate(date);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function inlineList(values: string[]): string {
  const clean = values.map(conceptValue).filter((v): v is string => !!v);
  return clean.length > 0 ? `[${clean.join(', ')}]` : '[]';
}

export function buildLearningMarkdown(opts: LearningMarkdownOptions): string {
  assertValidDate(opts.createdAt);
  const pattern = normalizeLearningPattern(opts.pattern);
  const id = requiredLine(opts.id, 'id');
  const type = scalar(opts.type, 'learning');
  const title = scalar(opts.title, 'Untitled learning');
  const source = scalar(opts.source, 'Oracle Learn');
  const footer = opts.footer ?? '*Added via Oracle Learn*';
  const createdDate = dateSlug(opts.createdAt);
  const timestamp = opts.createdAt.toISOString();
  const concepts = inlineList(opts.concepts);
  const hash = learningContentHash(pattern);
  const project = optionalScalar(opts.project);
  const tier = optionalScalar(opts.tier);

  return [
    '---',
    `id: ${id}`,
    `type: ${type}`,
    `title: ${title}`,
    `concepts: ${concepts}`,
    `tags: ${concepts}`,
    `created: ${createdDate}`,
    `indexed_at: ${timestamp}`,
    `updated_at: ${timestamp}`,
    `hash: ${hash}`,
    `source: ${source}`,
    ...(project ? [`project: ${project}`] : []),
    ...(tier ? [`tier: ${tier}`] : []),
    ...(opts.extra ?? []).map(([key, value]) => `${key}: ${value}`),
    `arra_id: ${id}`,
    `arra_type: ${type}`,
    `arra_concepts: ${concepts}`,
    `arra_created: ${timestamp}`,
    '---',
    '',
    `# ${stripQuotes(title)}`,
    '',
    pattern,
    '',
    '---',
    footer,
    ''
  ].join('\n');
}

function assertValidDate(date: Date): void {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    throw new TypeError('createdAt must be a valid Date');
  }
}

function requiredLine(value: string, field: string): string {
  const out = line(value);
  if (!out) throw new TypeError(`${field} is required`);
  return yamlScalar(out);
}

function optionalScalar(value: string | null | undefined): string | null {
  const out = line(value ?? '');
  return out ? yamlScalar(out) : null;
}

function scalar(value: string | undefined, fallback: string): string {
  return yamlScalar(line(value ?? '') || fallback);
}

function conceptValue(value: string): string | null {
  const out = line(value).replace(/[:,[\]]/g, ' ').replace(/\s+/g, ' ').trim();
  return out || null;
}

function line(value: string): string {
  return String(value).replace(/\r\n?/g, '\n').split('\n').map((part) => part.trim()).filter(Boolean).join(' ');
}

function yamlScalar(value: string): string {
  return /^[A-Za-z0-9][A-Za-z0-9._/@+-]*(?: [A-Za-z0-9._/@+-]+)*$/.test(value) ? value : JSON.stringify(value);
}

function stripQuotes(value: string): string {
  return value.startsWith('"') && value.endsWith('"') ? value.slice(1, -1) : value;
}
