/**
 * The ONE place the MCP tool switch is decided and written. Used by PUT /api/settings/tools (a full list),
 * POST /api/settings/tools/toggle (enable / disable / set) and the MCP tool oracle_tools: the name resolving, the
 * merge rule and the file write exist once, so the three doors cannot drift into three dialects.
 *
 * Locked tools: ALWAYS_ON_TOOLS (the MCP bridge and oracle_tools itself) can never be switched off through the
 * toggle / the MCP tool, so an agent cannot lock itself out. PUT stays the human's lever (Studio) and does not
 * apply that guard; the file it writes is the same.
 */
import fs from 'fs';
import path from 'path';
import {
  ALL_TOOL_NAMES,
  ALWAYS_ON_TOOLS,
  TOOL_GROUPS,
  envToolList,
  getEnabledToolNames,
  loadToolGroupConfig,
  normalizeToolName,
  resolveToolConfigSource,
} from '@/config/tool-groups.ts';
import { warnDeprecatedAlias } from '@/config/tool-alias-warn.ts';
import { retiredAliasNotice } from '@/mcp/aliases.ts';
import { ALL_TOOL_LIST, readExistingConfig, repoRoot, serializeToolConfig } from './tools-config.ts';

export interface ToolChangeRequest { enable?: string[]; disable?: string[]; set?: string[] }
export interface ToolChangeFailure {
  ok: false;
  status: 400 | 409;
  error: string;
  unknown?: string[];
  notices?: string[];
  locked?: string[];
}
export type ToolChangeSuccess = { ok: true; body: ReturnType<typeof serializeToolConfig> & Record<string, unknown> };

const isGroup = (name: string): name is keyof typeof TOOL_GROUPS => Object.hasOwn(TOOL_GROUPS, name);

/**
 * Canonical, de-duplicated tool names. A retired alias is "unknown" now: say which one and what replaced it (#2824).
 * Announced BEFORE validation, so a body that also carries an unknown tool still tells the caller about its retired
 * names. `groups` lets a group name ("knowledge") stand for its tools; `fromGroup` says which names came that way.
 */
export type ResolvedTools = { ok: true; names: string[]; fromGroup: Set<string> };
export function resolveToolNames(names: string[], groups: boolean): ResolvedTools | ToolChangeFailure {
  for (const name of names) warnDeprecatedAlias(name);
  const out = new Set<string>();
  const fromGroup = new Set<string>();
  const unknown: string[] = [];
  for (const raw of names) {
    if (groups && isGroup(raw)) {
      for (const tool of TOOL_GROUPS[raw]) { out.add(tool); fromGroup.add(tool); }
      continue;
    }
    const name = normalizeToolName(raw);
    if (ALL_TOOL_NAMES.has(name)) out.add(name);
    else if (!unknown.includes(name)) unknown.push(name);
  }
  if (!unknown.length) return { ok: true, names: [...out], fromGroup };
  const notices = unknown.map((name) => retiredAliasNotice(name)).filter((n): n is string => n !== null);
  return { ok: false, status: 400, error: 'Unknown MCP tools', unknown, ...(notices.length ? { notices } : {}) };
}

/** Writes the final selection: BOTH lists, because `enabled_tools` alone is additive (#2822). */
export function writeToolSelection(selection: Iterable<string>): void {
  const filePath = resolveToolConfigSource(repoRoot()).path;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const { allowed_tools: _dead, ...existing } = readExistingConfig(filePath);
  const selected = new Set(selection);
  const next = {
    ...existing,
    enabled_tools: ALL_TOOL_LIST.filter((name) => selected.has(name)),
    disabled_tools: ALL_TOOL_LIST.filter((name) => !selected.has(name)),
  };
  fs.writeFileSync(filePath, JSON.stringify(next, null, 2) + '\n');
}

const failure = (status: 400 | 409, error: string, extra: Partial<ToolChangeFailure> = {}): ToolChangeFailure => ({ ok: false, status, error, ...extra });

/** Apply enable / disable (merged into what is on now) or set (the full list). */
export function changeTools(req: ToolChangeRequest): ToolChangeSuccess | ToolChangeFailure {
  const { enable, disable, set } = req;
  if (!enable && !disable && !set) return failure(400, 'Nothing to change: give enable, disable or set');
  if (set && (enable || disable)) return failure(400, 'set is the full list: do not combine it with enable or disable');
  const on = enable ? resolveToolNames(enable, true) : null;
  const off = disable ? resolveToolNames(disable, true) : null;
  const full = set ? resolveToolNames(set, true) : null;
  for (const r of [on, off, full]) if (r && !r.ok) return r;

  const before = new Set(getEnabledToolNames(loadToolGroupConfig(repoRoot())));
  let next: Set<string>;
  let kept: string[] = [];
  if (full?.ok) {
    next = new Set(full.names);
    // The always-on tools stay on even when the list leaves them out (an agent must not lock itself out). This refused
    // the whole set until 2026-12-09, so "keep only these" needed the caller to know and name them; now it says so.
    kept = ALWAYS_ON_TOOLS.filter((name) => !next.has(name));
    for (const name of kept) next.add(name);
  } else {
    if (envToolList('ORACLE_ENABLED_TOOLS') || envToolList('ORACLE_DISABLED_TOOLS')) {
      return failure(409, 'ORACLE_ENABLED_TOOLS / ORACLE_DISABLED_TOOLS is set and beats the config file: unset it, or change it, to switch tools');
    }
    const turnOff = off?.ok ? off.names : [];
    const turnOn = on?.ok ? on.names : [];
    const explicitLocked = turnOff.filter((name) => ALWAYS_ON_TOOLS.includes(name) && !(off?.ok && off.fromGroup.has(name)));
    if (explicitLocked.length) return failure(400, `${explicitLocked.join(', ')} can never be disabled (an agent must not lock itself out)`, { locked: explicitLocked });
    kept = turnOff.filter((name) => ALWAYS_ON_TOOLS.includes(name));
    const both = turnOn.filter((name) => turnOff.includes(name) && !kept.includes(name));
    if (both.length) return failure(400, `${both.join(', ')} is in both enable and disable`);
    next = new Set([...before, ...turnOn]);
    for (const name of turnOff) if (!ALWAYS_ON_TOOLS.includes(name)) next.delete(name);
  }

  const enabledNow = ALL_TOOL_LIST.filter((name) => next.has(name) && !before.has(name));
  const disabledNow = ALL_TOOL_LIST.filter((name) => !next.has(name) && before.has(name));
  if (full || enabledNow.length || disabledNow.length) writeToolSelection(next);

  const hotReload = process.env.ORACLE_TOOL_GROUPS_HOT_RELOAD !== '0';
  return {
    ok: true,
    body: {
      success: true,
      changed: { enabled: enabledNow, disabled: disabledNow },
      ...(kept.length ? { kept_on: kept, kept_on_note: full ? 'not in your list, but always on' : 'part of a group you switched off, but always on' } : {}),
      hot_reload: hotReload,
      restart_needed: !hotReload,
      note: hotReload
        ? 'Saved. Takes effect on the next tools/list (hot reload).'
        : 'Saved, but ORACLE_TOOL_GROUPS_HOT_RELOAD=0: restart the MCP server for it to take effect.',
      ...serializeToolConfig(),
    },
  };
}
