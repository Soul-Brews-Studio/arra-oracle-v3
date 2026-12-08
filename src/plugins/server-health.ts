export interface HealthResult {
  healthy: boolean;
  healthPath: string;
  status?: number;
  error?: string;
}

/** What a health check needs to know about a running plugin server. */
export interface HealthTarget {
  config: { healthPath?: string };
  baseUrl: string;
  process: { exitCode: number | null };
}

const startTimeoutMs = () => Number(process.env.ARRA_PLUGIN_START_TIMEOUT_MS ?? 4000);
const healthTimeoutMs = () => Number(process.env.ARRA_PLUGIN_HEALTH_TIMEOUT_MS ?? 500);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const healthPathFor = (r: HealthTarget) => r.config.healthPath ?? '/health';

export async function health(r: HealthTarget): Promise<HealthResult> {
  const healthPath = healthPathFor(r);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), healthTimeoutMs());
  try {
    const res = await fetch(new URL(healthPath, r.baseUrl), { signal: controller.signal });
    return { healthy: res.ok, status: res.status, healthPath };
  } catch (error) {
    return {
      healthy: false,
      healthPath,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function waitForHealth(r: HealthTarget): Promise<HealthResult> {
  const deadline = Date.now() + startTimeoutMs();
  let last: HealthResult = { healthy: false, healthPath: healthPathFor(r) };
  while (Date.now() < deadline) {
    last = await health(r);
    if (last.healthy) return last;
    const code = r.process.exitCode;
    if (code !== null) { // the command ended (not found, crashed): no point waiting out the timeout
      return { ...last, error: `plugin server exited with code ${code}${code === 127 ? ' (command not found?)' : ''}` };
    }
    await sleep(100);
  }
  return last;
}
