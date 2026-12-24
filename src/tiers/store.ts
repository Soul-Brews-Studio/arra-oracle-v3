import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_TENANT_ID, activeTenantId } from '@/middleware/tenant.ts';
import { isPrivateSpace } from '@/middleware/private-spaces.ts';
import { canonicalSpaceId } from '@/middleware/space-id.ts';
import { keepOutOfGit, spaceRoot } from '@/vault/space-files.ts';
import { DEFAULT_VIEWS, defaultTiers } from './defaults.ts';
import { validateTiers, validateViews } from './validate.ts';
import { HUMAN_MOVE_SETTING, OVERRIDES_FILE, TIERS_SETTING, VIEWS_SETTING, type Tier, type Views } from './types.ts';

/** Reads one `settings` value by key. `getSetting` from src/db/index.ts, or a query on another connection. */
export type SettingReader = (key: string) => string | null;

/** The saved tier list, or the defaults when nothing valid is saved (a corrupt value never takes the page down). */
export function loadTiers(read: SettingReader): Tier[] {
  let raw: string | null = null;
  try { raw = read(TIERS_SETTING); } catch { /* no settings table yet */ }
  if (raw) {
    try {
      const checked = validateTiers(JSON.parse(raw));
      if (checked.ok) return checked.tiers;
      console.warn(`[tiers] saved ${TIERS_SETTING} is invalid (${checked.errors[0]}): using defaults`);
    } catch {
      console.warn(`[tiers] saved ${TIERS_SETTING} is not JSON: using defaults`);
    }
  }
  return defaultTiers();
}

/** The Superseded view's switch; on when nothing valid is saved. */
export function loadViews(read: SettingReader): Views {
  try {
    const raw = read(VIEWS_SETTING);
    const checked = raw ? validateViews(JSON.parse(raw)) : null;
    if (checked?.ok) return checked.views;
  } catch { /* not JSON, or no settings table */ }
  return { superseded: { ...DEFAULT_VIEWS.superseded } };
}

/** `human_move`: true only when saved as exactly "true" (default off: moving between tiers is the agents' job). */
export function loadHumanMove(read: SettingReader): boolean {
  try { return read(HUMAN_MOVE_SETTING) === 'true'; } catch { return false; }
}

export function saveHumanMove(write: (key: string, value: string) => void, on: boolean): void {
  write(HUMAN_MOVE_SETTING, on ? 'true' : 'false');
}

export function saveViews(write: (key: string, value: string) => void, views: Views): void {
  write(VIEWS_SETTING, JSON.stringify(views));
}

export function saveTiers(write: (key: string, value: string) => void, tiers: Tier[]): void {
  write(TIERS_SETTING, JSON.stringify(tiers));
}

/** One file per space: it names notes by path. The default space keeps the shared `ψ/memory/tier-overrides.json`. */
export function overridesPath(vaultRoot: string, space = activeTenantId()): string {
  return space === DEFAULT_TENANT_ID ? path.join(vaultRoot, OVERRIDES_FILE) : path.join(spaceRoot(vaultRoot, space), 'memory', path.basename(OVERRIDES_FILE));
}

/** `{ source_file: tier }` for the calling space: its own file over the shared one, which held every space's moves before. */
export function loadOverrides(vaultRoot: string | null | undefined): Record<string, string> {
  if (!vaultRoot) return {};
  return { ...readOverrides(overridesPath(vaultRoot, DEFAULT_TENANT_ID)), ...readOverrides(overridesPath(vaultRoot)) };
}

/** One override file as it is; empty when it is absent or unreadable. */
export function readOverrides(file: string): Record<string, string> {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, v]) => typeof v === 'string')) as Record<string, string>;
  } catch { return {}; }
}

export function writeOverride(vaultRoot: string, sourceFile: string, tier: string): void {
  const file = overridesPath(vaultRoot);
  const next = { ...readOverrides(file), [sourceFile]: tier };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const space = activeTenantId();
  if (isPrivateSpace(space)) keepOutOfGit(spaceRoot(vaultRoot, canonicalSpaceId(space))); // it may be the first file in there, and it names a note
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, 'utf-8');
  fs.renameSync(tmp, file);
}

/** Forget a file's override (after its frontmatter was written: step 0 would otherwise outrank the new `tier:` line). */
export function removeOverride(vaultRoot: string, sourceFile: string): void {
  for (const space of new Set([activeTenantId(), DEFAULT_TENANT_ID])) removeFrom(overridesPath(vaultRoot, space), sourceFile);
}

export function removeFrom(file: string, sourceFile: string): void {
  const current = readOverrides(file);
  if (!(sourceFile in current)) return;
  delete current[sourceFile];
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(current, null, 2)}\n`, 'utf-8');
  fs.renameSync(tmp, file);
}
