import { getSetting, setSetting } from '@/db/index.ts';
import { loadTiers, loadViews, saveTiers, saveViews } from './store.ts';
import type { Tier, Views } from './types.ts';

/** What GET /api/tiers serves and every tier tool returns: the list in ladder order, and the views. */
export function currentTiers(): { tiers: Tier[]; views: Views } {
  return { tiers: loadTiers(getSetting), views: loadViews(getSetting) };
}

export function commitTiers(tiers: Tier[], views: Views): { tiers: Tier[]; views: Views } {
  saveTiers(setSetting, tiers);
  saveViews(setSetting, views);
  return currentTiers();
}
