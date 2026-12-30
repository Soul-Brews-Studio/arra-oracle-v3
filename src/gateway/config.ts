/**
 * Gateway configuration loader.
 *
 * Reads `oracle-gateway.json` from ORACLE_DATA_DIR.
 * If the file is missing, returns null (all routes stay local).
 */
import fs from 'fs';
import path from 'path';
import type { HooksConfig } from './hooks.ts';

export interface ServiceConfig {
  url: string;
  healthCheck?: string;
  timeout?: number;
}

export interface RouteConfig {
  match: string;
  service: string;
  fallback?: 'fts5' | 'empty' | 'error';
}

export interface GatewayConfig {
  services: Record<string, ServiceConfig>;
  routes: RouteConfig[];
  hooks?: HooksConfig;
  /**
   * Per-hook options keyed by hook name. Each hook reads its own slot via
   * `ctx.meta.hook_options[<name>]`. Optional — hooks should provide sensible
   * defaults when missing.
   */
  hook_options?: Record<string, unknown>;
}

function configFileName(): string { return 'oracle-gateway.json'; }

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function loadGatewayConfig(dataDir: string): GatewayConfig | null {
  const configPath = path.join(dataDir, configFileName());

  if (fs.existsSync(configPath)) {
    try {
      const raw = fs.readFileSync(configPath, 'utf-8');
      return JSON.parse(raw) as GatewayConfig;
    } catch (e) {
      console.warn(`[Gateway] Failed to parse ${configPath}:`, e);
      return null;
    }
  }

  return null;
}

/**
 * Watch the gateway config file and invoke onChange when content changes.
 * Mirrors watchToolGroupConfig: fs.watch + 200ms debounce + no-op suppression
 * + malformed-JSON survival + directory-fallback for first-time creation.
 * Returns a stop function.
 */
export function watchGatewayConfig(
  dataDir: string,
  onChange: (next: GatewayConfig | null) => void,
): () => void {
  const configPath = path.join(dataDir, configFileName());
  const watchers: fs.FSWatcher[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let poller: ReturnType<typeof setInterval> | null = null;
  let last = JSON.stringify(loadGatewayConfig(dataDir));

  const reloadIfChanged = (): void => {
    // Malformed JSON survival: if the file exists but failed to parse,
    // loadGatewayConfig returns null AND prints a warning. We only swap
    // the live state when the new result is either a valid config or a
    // genuine deletion (file no longer exists). Mid-edit syntax errors
    // are silently ignored so the running gateway keeps its last good
    // state until the user saves a valid file.
    const fileMissing = !fs.existsSync(configPath);
    const next = loadGatewayConfig(dataDir);
    if (next === null && !fileMissing) {
      // file exists but failed to parse — hold last good
      return;
    }
    const serialized = JSON.stringify(next);
    if (serialized === last) return;
    console.log('[Gateway] Config changed — reloading');
    try {
      onChange(next);
      last = serialized;
    } catch (error) {
      console.warn(`[Gateway] Config reload callback failed: ${errorMessage(error)}`);
    }
  };

  const tick = (): void => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      reloadIfChanged();
    }, 200);
  };

  // fs.watch can drop create/delete events under raw `bun test` load. Polling
  // the resolved config keeps no-op writes silent while making creation tests
  // deterministic.
  poller = setInterval(reloadIfChanged, 100);
  poller.unref?.();

  try {
    if (fs.existsSync(dataDir)) {
      // Always watch the directory: file watchers may miss unlink/replace
      // events for a directly watched file on some platforms.
      watchers.push(
        fs.watch(dataDir, { persistent: false }, (_event, filename) => {
          if (filename === configFileName()) tick();
        }),
      );
    }
    if (fs.existsSync(configPath)) {
      watchers.push(fs.watch(configPath, { persistent: false }, tick));
    }
  } catch {
    // fs.watch can fail on platforms without inotify — keep going.
  }

  return () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (poller) {
      clearInterval(poller);
      poller = null;
    }
    for (const w of watchers) {
      try {
        w.close();
      } catch {}
    }
  };
}
