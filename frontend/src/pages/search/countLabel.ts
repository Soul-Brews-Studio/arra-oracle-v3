import type { SearchResult } from '../../api/oracle';

/**
 * The count of a search in words (#3466): "46 notes from 314 matching parts" when more parts of notes match than the pages
 * hold, else "46 results". A plus means "at least". The same words as the CLI (cli/src/lib/count-label.ts).
 */
export function countLabel({ total, totalCapped, matched, matchedCapped }: Pick<SearchResult, 'total' | 'totalCapped' | 'matched' | 'matchedCapped'>): string {
  const count = (value: number, capped?: boolean) => `${value.toLocaleString()}${capped ? '+' : ''}`;
  if (matched === undefined || matched <= total) return `${count(total, totalCapped)} results`;
  return `${count(total, totalCapped)} ${total === 1 ? 'note' : 'notes'} from ${count(matched, matchedCapped)} matching parts`;
}
