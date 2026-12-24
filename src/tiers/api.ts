import { getSetting, setSetting } from '@/db/index.ts';
import { announceTierTools } from './tool-changes.ts';
import { loadHumanMove, loadTiers, loadViews, saveHumanMove, saveTiers, saveViews } from './store.ts';
import type { Tier, Views } from './types.ts';

export interface TiersState { tiers: Tier[]; views: Views; human_move: boolean }

/** What GET /api/tiers serves and every tier tool returns: the list in ladder order, the views, and `human_move`. */
export function currentTiers(): TiersState {
  return { tiers: loadTiers(getSetting), views: loadViews(getSetting), human_move: loadHumanMove(getSetting) };
}

export function commitTiers(tiers: Tier[], views: Views, humanMove?: boolean): TiersState {
  const before = loadTiers(getSetting);
  saveTiers(setSetting, tiers);
  saveViews(setSetting, views);
  if (humanMove !== undefined) saveHumanMove(setSetting, humanMove);
  const state = currentTiers();
  announceTierTools(before, state.tiers);
  return state;
}
