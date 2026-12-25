// The tier editor's state and rules, without React: rows, reorder, a new tier, what the server will be sent.
import type { ResolveMove, Tier, TierFade, TiersPayload, TierSearch, TierTool } from '../../api/tiers';
import { inLadder } from './tiersModel';

/** A row of the editor: a tier, whether the server already has it (its key is then read-only), and a stable id. */
export interface Row { id: string; saved: boolean; tier: Tier }

export const KEY = /^[a-z][a-z0-9-]{0,31}$/;
export const PALETTE = ['#C084FC', '#F472B6', '#60A5FA', '#4ADE80', '#22D3EE', '#FBBF24', '#A8A8A8', '#34D399', '#FB923C'];

/** The ladder is the tiers that are on, in order; the ones that are off sit below it (Nat 2026-12-08), out of the ladder. */
export const settle = (rows: Row[]): Row[] => [...rows.filter((row) => row.tier.enabled), ...rows.filter((row) => !row.tier.enabled)];

export const toRows = (tiers: Tier[]): Row[] => settle(inLadder(tiers).map((tier) => ({ id: tier.key, saved: true, tier })));

/** `Client notes` -> `client-notes`, a legal key (lower case, digits, dashes, starts with a letter, at most 32). */
export function slugKey(label: string): string {
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/^[^a-z]+/, '').slice(0, 32).replace(/-+$/, '');
  return slug;
}

export function moveRow<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const out = [...list];
  const [item] = out.splice(from, 1);
  out.splice(to, 0, item);
  return out;
}

export function newRow(rows: Row[]): Row {
  let n = rows.length + 1;
  const keys = new Set(rows.map((row) => row.tier.key));
  while (keys.has(`tier-${n}`)) n += 1;
  const tier: Tier = { key: `tier-${n}`, label: '', color: PALETTE[rows.length % PALETTE.length], order: rows.length + 1, enabled: true, search: 'normal', fade: 'normal', from: [], agents_only: false };
  return { id: `new-${Date.now()}-${n}`, saved: false, tier };
}

export function patchRow(rows: Row[], id: string, patch: Partial<Tier>): Row[] {
  return rows.map((row) => (row.id === id ? { ...row, tier: { ...row.tier, ...patch } } : row));
}

/** The drawer's Save: the edited row replaces its old self, or joins the list when it is new. */
export const applyDraft = (rows: Row[], draft: Row): Row[] =>
  settle(rows.some((row) => row.id === draft.id) ? rows.map((row) => (row.id === draft.id ? draft : row)) : [...rows, draft]);

/** The switch: turning a tier on puts it at the bottom of the ladder; turning it off drops it below the ladder. */
export function setEnabled(rows: Row[], id: string, enabled: boolean): Row[] {
  const row = rows.find((item) => item.id === id);
  if (!row || row.tier.enabled === enabled) return rows;
  const changed = { ...row, tier: { ...row.tier, enabled } };
  return settle(enabled ? [...rows.filter((item) => item.id !== id), changed] : rows.map((item) => (item.id === id ? changed : item)));
}

/** Move one row up or down inside its own group (the ladder, or the off rows): a row never crosses the line. */
export function nudge(rows: Row[], id: string, by: -1 | 1): Row[] {
  const from = rows.findIndex((row) => row.id === id);
  const to = from + by;
  return rows[to] && rows[to].tier.enabled === rows[from].tier.enabled ? moveRow(rows, from, to) : rows;
}

/** Drop `id` where `onto` is, only inside one group. */
export function dropRow(rows: Row[], id: string, onto: string): Row[] {
  const from = rows.findIndex((row) => row.id === id);
  const to = rows.findIndex((row) => row.id === onto);
  return from < 0 || to < 0 || rows[from].tier.enabled !== rows[to].tier.enabled ? rows : moveRow(rows, from, to);
}

/** A label typed into an unsaved row names its key too, until the key has been edited by hand. */
export function relabel(rows: Row[], id: string, label: string): Row[] {
  return rows.map((row) => {
    if (row.id !== id) return row;
    const follows = !row.saved && (row.tier.key === slugKey(row.tier.label) || /^tier-\d+$/.test(row.tier.key));
    return { ...row, tier: { ...row.tier, label, key: follows ? slugKey(label) || row.tier.key : row.tier.key } };
  });
}

/** The server's rule (src/tiers/tools.ts TOOL_VERB); it also refuses a name another tool has. */
export const TOOL_VERB = /^[a-z][a-z0-9_]{1,30}$/;
/** One field of the tool typed or picked. No name and no description = the tier brings no tool. */
export function editTool(tool: TierTool | undefined, patch: Partial<TierTool>): TierTool | undefined {
  const next: TierTool = { verb: '', description: '', ...tool, ...patch };
  return next.verb || next.description ? next : undefined;
}
/** A tool this edit changed that the server would refuse. One left as it was saved blocks nothing. */
export const badTool = (tool: TierTool | undefined, saved: TierTool | undefined): boolean =>
  !!tool && JSON.stringify(tool) !== JSON.stringify(saved) && (!TOOL_VERB.test(tool.verb) || !tool.description.trim());

export const fromText = (from: string[]): string => from.join(', ');
export const parseFrom = (text: string): string[] => text.split(',').map((part) => part.trim()).filter(Boolean);
/** "white, Neo" -> ["white", "neo"]: the peers a tier is shared with (#3170 step 3). None = not shared. */
export const parsePeers = (text: string): string[] => [...new Set(text.split(/[,\s]+/).map((part) => part.trim().toLowerCase()).filter(Boolean))];
export const peersText = (shared: Tier['shared']): string => (Array.isArray(shared) ? shared.join(', ') : '');

/** The first problem a save would hit (the server checks again): empty label, bad or duplicate key. */
export function problemOf(rows: Row[], locked: Tier[]): { id: string; why: 'label' | 'key' | 'dup' } | null {
  const seen = new Set(locked.map((tier) => tier.key));
  for (const row of rows) {
    if (!row.tier.label.trim()) return { id: row.id, why: 'label' };
    if (!KEY.test(row.tier.key)) return { id: row.id, why: 'key' };
    if (seen.has(row.tier.key)) return { id: row.id, why: 'dup' };
    seen.add(row.tier.key);
  }
  return null;
}

/** What PUT /api/tiers gets: the rows in ladder order, then the locked tiers (Archive) last, `order` renumbered from 1. */
export function toPayload(rows: Row[], locked: Tier[]): Tier[] {
  return [...rows.map((row) => row.tier), ...locked].map((tier, i) => ({ ...tier, label: tier.label.trim(), order: i + 1 }));
}

export const isDirty = (rows: Row[], locked: Tier[], supersededOn: boolean, humanMove: boolean, saved: TiersPayload | null): boolean =>
  !saved || supersededOn !== saved.views.superseded.enabled || humanMove !== saved.humanMove
    || JSON.stringify(toPayload(rows, locked)) !== JSON.stringify(toPayload(toRows(saved.tiers.filter((t) => !t.locked)), saved.tiers.filter((t) => t.locked)));

export const SEARCH_LABELS: Record<TierSearch, string> = { boost: 'boost', normal: 'normal', ask: 'on ask', hidden: 'hidden' };
export const FADE_LABELS: Record<TierFade, string> = { never: 'never', slow: 'slow', normal: 'normal', fast: 'fast', none: 'no' };

/**
 * Whether a save changed how existing notes would sort: a tier switched on or off, or its auto-fill changed, or a new
 * tier with auto-fill (then the Studio offers "Re-sort existing notes?"). Order, name, colour, search and fade do not.
 */
export function needsResort(before: TiersPayload, after: TiersPayload): boolean {
  const was = new Map(before.tiers.map((tier) => [tier.key, tier]));
  return after.tiers.some((tier) => {
    const old = was.get(tier.key);
    return old ? old.enabled !== tier.enabled || JSON.stringify(old.from) !== JSON.stringify(tier.from) : tier.from.length > 0;
  }) || before.tiers.some((tier) => !after.tiers.some((next) => next.key === tier.key) && tier.from.length > 0);
}

/** `learning → inbox 120`, one per move, biggest first; labels come from the tier list when it has the key. */
export function moveLines(moves: ResolveMove[], labels: Record<string, string>): string[] {
  return [...moves].sort((a, b) => b.count - a.count).map((m) => `${labels[m.from] ?? m.from} → ${labels[m.to] ?? m.to} ${m.count.toLocaleString('en-US')}`);
}
