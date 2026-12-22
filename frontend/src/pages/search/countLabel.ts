import type { SearchResult } from '../../api/oracle';

/**
 * The count of a search in words (#3466): "36 results · 300 matching parts" when more parts of notes match than the pages
 * hold, else "36 results". The two numbers count different things: meaning search gives rows no part of which matched.
 * A plus means "at least". The same words as the CLI (cli/src/lib/count-label.ts).
 */
export function countLabel({ total, totalCapped, matched, matchedCapped }: Pick<SearchResult, 'total' | 'totalCapped' | 'matched' | 'matchedCapped'>): string {
  const words = (value: number, capped: boolean | undefined, one: string) =>
    `${value.toLocaleString()}${capped ? '+' : ''} ${value === 1 && !capped ? one : `${one}s`}`;
  const results = words(total, totalCapped, 'result');
  return matched === undefined || matched <= total ? results : `${results} · ${words(matched, matchedCapped, 'matching part')}`;
}
