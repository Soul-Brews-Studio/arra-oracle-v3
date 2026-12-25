import { existsSync, readFileSync } from "fs";
import { homedir } from "os";
import { dirname, join, parse, resolve } from "path";
import { globalConfigPath, findProjectConfigPath, loadConfigSources, resolveOracleApiBase, type ResolvedApiBase } from "../lib/config.ts";
import { ownArra } from "../lib/own-arra.ts";
import { ownCommand } from "./own.ts";
import type { HealthStatusEnum, HealthSubsystem } from "../../../src/routes/health/subsystems.ts";

export type DoctorStatus = "pass" | "fail" | "warn";
export type McpProbe = (input: { env: NodeJS.ProcessEnv; cwd: string; resolved: ResolvedApiBase }) => Promise<{ toolCount: number; detail?: string }>;

export interface DoctorCheck {
  id: string;
  label: string;
  status: DoctorStatus;
  critical: boolean;
  detail?: string;
  data?: unknown;
}

export interface DoctorReport {
  ok: boolean;
  resolved: ResolvedApiBase;
  checks: DoctorCheck[];
}

type DoctorOptions = { env?: NodeJS.ProcessEnv; cwd?: string; fetcher?: typeof fetch; mcpProbe?: McpProbe; timeoutMs?: number };
type HealthPayload = { healthStatus?: HealthStatusEnum; state?: HealthStatusEnum; status?: string; subsystems?: Record<string, HealthSubsystem> };
const CLI_PACKAGE = "arra-oracle-v3";

function ok(id: string, label: string, detail?: string, data?: unknown): DoctorCheck {
  return { id, label, status: "pass", critical: true, detail, data };
}

function fail(id: string, label: string, detail?: string, data?: unknown): DoctorCheck {
  return { id, label, status: "fail", critical: true, detail, data };
}

function warn(id: string, label: string, detail?: string, data?: unknown): DoctorCheck {
  return { id, label, status: "warn", critical: false, detail, data };
}

async function fetchJson(baseUrl: string, path: string, fetcher: typeof fetch, timeoutMs: number): Promise<{ status: number; data: any }> {
  const res = await fetcher(`${baseUrl}${path}`, { signal: AbortSignal.timeout(timeoutMs) });
  let data: any = null;
  try { data = await res.json(); } catch { /* non-json */ }
  return { status: res.status, data };
}

function subsystemCheck(id: string, label: string, subsystem: HealthSubsystem | undefined, mode: "strict" | "soft"): DoctorCheck {
  if (!subsystem) return fail(id, label, "missing from /api/health subsystem detail");
  const detail = id === "embedder.reachable" ? appendSubsystemReason(subsystem) : subsystem.detail;
  if (subsystem.status === "healthy") return ok(id, label, subsystem.detail, subsystem.data);
  if (mode === "soft" && subsystem.status === "degraded") return warn(id, label, detail, subsystem.data);
  return fail(id, label, subsystem.detail, subsystem.data);
}

function healthOverallCheck(health: HealthPayload): DoctorCheck {
  const status = health.healthStatus ?? health.state ?? normalizeLegacyStatus(health.status);
  if (status === "healthy") return ok("backend.status", "overall health", "healthy", health);
  if (status === "degraded") return warn("backend.status", "overall health", "degraded; see subsystem detail", health);
  return fail("backend.status", "overall health", status ?? "unknown", health);
}

function normalizeLegacyStatus(status: unknown): HealthStatusEnum | undefined {
  if (status === "ok") return "healthy";
  if (status === "degraded") return "degraded";
  if (status === "draining") return "down";
  return undefined;
}

function pickSubsystem(subsystems: Record<string, HealthSubsystem> | undefined, ...names: string[]) {
  return names.map(name => subsystems?.[name]).find(Boolean);
}

export async function runDoctor(options: DoctorOptions = {}): Promise<DoctorReport> {
  const env = options.env ?? process.env;
  const cwd = options.cwd ?? process.cwd();
  const fetcher = options.fetcher ?? fetch;
  const timeoutMs = options.timeoutMs ?? 3000;
  const checks: DoctorCheck[] = [];
  let resolved: ResolvedApiBase;
  let healthPayload: HealthPayload | null = null;

  try {
    resolved = resolveOracleApiBase({ env, cwd });
    const target = resolved.target ? ` target=${resolved.target}` : "";
    checks.push(ok("config.resolved", "resolved API target", `${resolved.url} (${resolved.source}${target})`, resolved));
  } catch (err) {
    resolved = { url: "", source: "default" };
    checks.push(fail("config.resolved", "resolved API target", err instanceof Error ? err.message : String(err)));
  }

  try { loadConfigSources({ env, cwd }); } catch (err) {
    checks.push(fail("config.files", "config files parse", err instanceof Error ? err.message : String(err)));
  }

  const staleGlobalInstall = staleGlobalInstallRef({ env, cwd });
  if (staleGlobalInstall) {
    checks.push(warn("install.global", "stale global install reference", staleGlobalInstall));
  }

  const projectPath = findProjectConfigPath(cwd);
  const globalPath = globalConfigPath(env);
  checks.push((projectPath && existsSync(projectPath)) ? ok("config.project", "project config file", projectPath) : warn("config.project", "project config file", "not found"));
  checks.push(existsSync(globalPath) ? ok("config.global", "global config file", globalPath) : warn("config.global", "global config file", `not found (${globalPath})`));

  if (resolved.url) {
    try {
      const health = await fetchJson(resolved.url, "/api/health", fetcher, timeoutMs);
      healthPayload = health.data;
      checks.push(health.status >= 200 && health.status < 300
        ? ok("backend.reachable", "backend reachable", `${resolved.url}/api/health HTTP ${health.status}`, health.data)
        : fail("backend.reachable", "backend reachable", `${resolved.url}/api/health HTTP ${health.status}`, health.data));
      if (health.status >= 200 && health.status < 300) checks.push(healthOverallCheck(health.data));
    } catch (err) {
      checks.push(fail("backend.reachable", "backend reachable", err instanceof Error ? err.message : String(err)));
    }
  }

  const subsystems = healthPayload?.subsystems;
  checks.push(subsystemCheck("db.writable", "DB writable", pickSubsystem(subsystems, "database", "db"), "strict"));
  checks.push(subsystemCheck("fts.healthy", "FTS healthy", pickSubsystem(subsystems, "fts"), "strict"));
  checks.push(subsystemCheck("vector.backend", "vector backend", pickSubsystem(subsystems, "vector"), "soft"));
  checks.push(subsystemCheck("embedder.reachable", "embedder reachable", pickSubsystem(subsystems, "embedder"), "soft"));
  checks.push(subsystemCheck("plugins.loaded", "plugins loaded", pickSubsystem(subsystems, "plugins", "plugin"), "soft"));

  try {
    const mcp = await (options.mcpProbe ?? defaultMcpProbe)({ env, cwd, resolved });
    checks.push(ok("mcp.launchable", "MCP launchable", mcp.detail ?? `${mcp.toolCount} tool(s) listed`, mcp));
  } catch (err) {
    checks.push(fail("mcp.launchable", "MCP launchable", err instanceof Error ? err.message : String(err)));
  }

  return { ok: checks.every(check => check.status !== "fail" || !check.critical), resolved, checks };
}

function staleGlobalInstallRef(options: { env: NodeJS.ProcessEnv; cwd: string }): string | undefined {
  const installRoot = options.env.BUN_INSTALL?.trim();
  if (!installRoot) return undefined;
  const marker = join(installRoot, "global", "node_modules", CLI_PACKAGE);
  if (!existsSync(marker)) return;

  if (!isArraRepo(options.cwd)) return;

  return `found global install candidate at ${marker}; remove stale package with: bun remove -g ${CLI_PACKAGE}`;
}

function isArraRepo(cwd: string): boolean {
  let dir = resolve(cwd);
  const stop = parse(homedir()).root;
  while (dir && dir !== stop) {
    const manifest = join(dir, "package.json");
    if (existsSync(manifest)) {
      try {
        const raw = JSON.parse(readFileSync(manifest, "utf8"));
        if (raw?.name === CLI_PACKAGE) return true;
      } catch {
        // Ignore malformed package manifests in ancestor directories.
      }
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return false;
}

function appendSubsystemReason(subsystem: HealthSubsystem): string | undefined {
  if (subsystem.status !== "degraded") return subsystem.detail;
  const data = subsystem.data;
  if (!data || typeof data !== "object") return subsystem.detail;
  const reason = (data as Record<string, unknown>).reason;
  if (typeof reason !== "string" || !reason.trim()) return subsystem.detail;

  const normalized = subsystem.detail ? `; ${systemMessage(reason)}` : systemMessage(reason);
  return `${subsystem.detail}${normalized}`;
}

function systemMessage(reason: string): string {
  return `reason: ${reason}`;
}

async function defaultMcpProbe(input: { env: NodeJS.ProcessEnv; cwd: string; resolved: ResolvedApiBase }) {
  const { listExternalMcpTools } = await import("../../../src/mcp/client.ts");
  const repoRoot = resolve(import.meta.dir, "../../..");
  const api = input.resolved.url || input.env.ORACLE_API || input.env.NEO_ARRA_API || "";
  const tools = await listExternalMcpTools({
    command: "bun",
    args: ["bin/mcp.ts"],
    cwd: repoRoot,
    timeoutMs: 5000,
    env: cleanEnv({
      ...input.env,
      ORACLE_API: api,
      ORACLE_HTTP_URL: input.env.ORACLE_HTTP_URL || api,
      ORACLE_FILE_WATCHER: "0",
      ORACLE_GATEWAY_HOT_RELOAD: "0",
      ORACLE_EMBEDDER: input.env.ORACLE_EMBEDDER || "none",
    }),
  });
  return { toolCount: tools.length, detail: `${tools.length} MCP tool(s) listed` };
}

function cleanEnv(env: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(Object.entries(env).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

function label(status: DoctorStatus): string {
  if (status === "pass") return "PASS";
  if (status === "warn") return "WARN";
  return "FAIL";
}

export async function doctorCommand(args: string[]): Promise<number> {
  const own = ownArra(), json = args.includes("--json");
  if (own && json) {
    console.log(JSON.stringify({ ok: true, own: own.root, checks: [] }, null, 2));
    return 0;
  }
  if (own) {
    console.log(`Your own arra answers here, from ${own.root}. It needs no server, so there is none to look at.`);
    return await ownCommand([], { once: true }) ?? 0;
  }
  const report = await runDoctor();
  if (json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log("ARRA Doctor\n");
    for (const check of report.checks) {
      const suffix = check.detail ? ` — ${check.detail}` : "";
      console.log(`${label(check.status)} ${check.label}${suffix}`);
    }
  }
  return report.ok ? 0 : 1;
}
