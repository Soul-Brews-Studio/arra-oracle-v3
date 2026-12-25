import { dirname } from 'node:path';
import { defaultTierOfType } from '../content-types/registry.ts';
import { noteRef } from '../util/log-text.ts';
import { TYPE_TIER } from './defaults.ts';
import { matchesGlob } from './glob.ts';
import { FALLBACK_TIER, UNKNOWN_TIER, type Tier } from './types.ts';

export interface TierInput {
  /** `tier:` from the note's frontmatter, if it has one. */
  frontmatterTier?: string | null;
  sourceFile: string;
  /** The note's old `type` (principle, pattern, retro, learning, ...). */
  type: string;
}

const warned = new Set<string>();

/** One warning per unknown key per process, so a reindex of 10k such notes does not print 10k lines. */
function warnUnknown(key: string, sourceFile: string): void {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`[tiers] unknown tier (${key.length} chars) in ${dirname(sourceFile)}/ (${noteRef(sourceFile)}): filed under "${UNKNOWN_TIER}". Add the tier or fix the note.`);
}

/** Test hook: forget which unknown keys were already warned about. */
export function resetTierWarnings(): void { warned.clear(); }

/**
 * A mined copy of another repo (`ψ/learn/<owner>/<repo>/origin/...`, also nested inside another vault's path).
 * Its folders are THAT repo's folders: another oracle's ψ/memory/resonance is not ours. Folder rules skip it.
 */
export const isMinedCopy = (sourceFile: string) => sourceFile.startsWith('ψ/learn/') || sourceFile.includes('/ψ/learn/');

/** How specific a glob is: its literal characters. `ψ/inbox/handoff/**` beats `ψ/inbox/**`. */
const specificity = (glob: string) => glob.replace(/[*?]/g, '').length;

/**
 * Which tier a note belongs to. First match wins:
 * 0. `overrides[source_file]` (a move that could not touch the file)
 * 1. frontmatter `tier:` if the key is in the list (unknown key -> learning, one warning)
 * 2. a folder rule (`from` globs) of an ENABLED tier; when several match, the most specific glob wins, then ladder order.
 *    Never for a mined copy under ψ/learn/ (isMinedCopy): those folders belong to the repo that was copied.
 * 3. the old type: principle -> principle, retro -> retro; else the type's own default_tier (decision -> resonance), when that tier exists and is enabled
 * 4. learning
 * Steps 2-4 never fill a tier that is switched off. Steps 0-1 do: a note that names a tier lands there, and stays
 * out of search and the tabs until the tier is switched on.
 */
export function resolveTier(input: TierInput, tiers: readonly Tier[], overrides: Readonly<Record<string, string>> = {}): string {
  const known = (key: string | null | undefined): key is string => !!key && tiers.some((t) => t.key === key);
  const open = (key: string | null | undefined): key is string => !!key && tiers.some((t) => t.key === key && t.enabled);

  const override = overrides[input.sourceFile];
  if (known(override)) return override;

  const fm = input.frontmatterTier?.trim();
  if (fm) {
    if (known(fm)) return fm;
    warnUnknown(fm, input.sourceFile);
    return UNKNOWN_TIER;
  }

  const ladder = [...tiers].filter((t) => t.enabled).sort((a, b) => a.order - b.order);
  let best: { key: string; score: number } | null = null;
  for (const tier of isMinedCopy(input.sourceFile) ? [] : ladder) {
    for (const glob of tier.from) {
      if (!matchesGlob(input.sourceFile, glob)) continue;
      const score = specificity(glob);
      if (!best || score > best.score) best = { key: tier.key, score };
    }
  }
  if (best) return best.key;

  const byType = TYPE_TIER[input.type] ?? defaultTierOfType(input.type);
  if (open(byType)) return byType;
  return open(FALLBACK_TIER) ? FALLBACK_TIER : ladder[0]?.key ?? FALLBACK_TIER;
}
