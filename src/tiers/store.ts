import fs from 'node:fs';
import path from 'node:path';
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

export function overridesPath(vaultRoot: string): string { return path.join(vaultRoot, OVERRIDES_FILE); }

/** `{ source_file: tier }` from the vault's override file; empty when it is absent or unreadable. */
export function loadOverrides(vaultRoot: string | null | undefined): Record<string, string> {
  if (!vaultRoot) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(overridesPath(vaultRoot), 'utf-8')) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, v]) => typeof v === 'string')) as Record<string, string>;
  } catch { return {}; }
}

export function writeOverride(vaultRoot: string, sourceFile: string, tier: string): void {
  const file = overridesPath(vaultRoot);
  const next = { ...loadOverrides(vaultRoot), [sourceFile]: tier };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, 'utf-8');
  fs.renameSync(tmp, file);
}

/** Forget a file's override (after its frontmatter was written: step 0 would otherwise outrank the new `tier:` line). */
export function removeOverride(vaultRoot: string, sourceFile: string): void {
  const current = loadOverrides(vaultRoot);
  if (!(sourceFile in current)) return;
  delete current[sourceFile];
  const file = overridesPath(vaultRoot);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(current, null, 2)}\n`, 'utf-8');
  fs.renameSync(tmp, file);
}
