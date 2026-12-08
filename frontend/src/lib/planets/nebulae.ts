// Pairwise concept-overlap nebulae between clusters.

import type { NebulaMeta } from 'knowledge-map-3d';

export interface ClusterCenterLite {
  cx: number;
  cy: number;
  cz: number;
}

export interface NebulaOptions {
  minShared?: number;
  /** Keep only the strongest pairs. Each nebula is its own particle cloud (1,200-3,200 points, one draw
   *  call), so 413 clusters made 60,942 nebulae and froze the Planets page (2026-12-07). */
  maxNebulae?: number;
}

export const MAX_NEBULAE = 120;

export function buildNebulae(
  projectConcepts: Map<string, Set<string>>,
  clusterCenters: Map<string, ClusterCenterLite>,
  options: NebulaOptions = {},
): NebulaMeta[] {
  const minShared = options.minShared ?? 3;
  const maxNebulae = options.maxNebulae ?? MAX_NEBULAE;
  const keys = Array.from(projectConcepts.keys())
    .filter((k) => clusterCenters.has(k))
    .sort();

  // Score every pair first (cheap), then build only the strongest ones.
  const pairs: { a: string; b: string; jaccard: number }[] = [];
  for (let i = 0; i < keys.length; i++) {
    const A = projectConcepts.get(keys[i]);
    if (!A) continue;
    for (let j = i + 1; j < keys.length; j++) {
      const B = projectConcepts.get(keys[j]);
      if (!B) continue;
      const { shared, jaccard } = overlap(A, B);
      if (shared >= minShared) pairs.push({ a: keys[i], b: keys[j], jaccard });
    }
  }
  pairs.sort((x, y) => y.jaccard - x.jaccard || (x.a + x.b).localeCompare(y.a + y.b));

  const out: NebulaMeta[] = [];
  for (const { a, b, jaccard } of pairs.slice(0, maxNebulae)) {
    const ca = clusterCenters.get(a)!;
    const cb = clusterCenters.get(b)!;
    out.push({
      id: `neb-${a}-${b}`,
      clusterA: a,
      clusterB: b,
      cx: (ca.cx + cb.cx) / 2,
      cy: (ca.cy + cb.cy) / 2,
      cz: (ca.cz + cb.cz) / 2,
      strength: jaccard,
      color: conceptHueColor(sharedConcepts(projectConcepts.get(a)!, projectConcepts.get(b)!)),
    });
  }
  return out;
}

export function overlap(a: Set<string>, b: Set<string>): { shared: number; jaccard: number } {
  let shared = 0;
  for (const v of a) if (b.has(v)) shared++;
  const union = a.size + b.size - shared;
  return { shared, jaccard: union === 0 ? 0 : shared / union };
}

function sharedConcepts(a: Set<string>, b: Set<string>): string[] {
  const out: string[] = [];
  for (const v of a) if (b.has(v)) out.push(v);
  return out.sort();
}

function conceptHueColor(concepts: string[]): string {
  let h = 0;
  for (const c of concepts) {
    for (let i = 0; i < c.length; i++) h = (h + c.charCodeAt(i)) % 360;
  }
  return hslToHex(h, 70, 60);
}

function hslToHex(h: number, s: number, l: number): string {
  const sN = s / 100;
  const lN = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sN * Math.min(lN, 1 - lN);
  const f = (n: number) => lN - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const toHex = (v: number) => Math.round(v * 255).toString(16).padStart(2, '0');
  return `#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`;
}
