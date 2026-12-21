/**
 * #3160: run a probe against the vector sidecar (src/vector-server.ts) in a child process. HOME must be a temp dir before start
 * (os.homedir() ignores a later change), so the real plugin dirs of the machine are never read; plugin dir, data dir and cwd are
 * temp dirs too. The probe prints one `PROBE <json>` line; this returns the parsed json, or throws with the child's output.
 */
import fs from 'node:fs';
import path from 'node:path';

export const sidecarEntry = path.resolve(import.meta.dir, '../../../src/vector-server.ts');

export async function runSidecarProbe(root: string, plugins: string, probe: string): Promise<unknown> {
  for (const dir of ['home', 'data', 'cwd']) fs.mkdirSync(path.join(root, dir), { recursive: true });
  fs.mkdirSync(plugins, { recursive: true });
  const env: Record<string, string> = { PATH: process.env.PATH ?? '', HOME: path.join(root, 'home'), MAW_PLUGINS_DIR: plugins,
    ORACLE_DATA_DIR: path.join(root, 'data'), ORACLE_DB_PATH: path.join(root, 'data', 'oracle.db'), VECTOR_PORT: '0' };
  const child = Bun.spawn([process.execPath, '-e', probe], { cwd: path.join(root, 'cwd'), env, stdout: 'pipe', stderr: 'pipe' });
  const [out, err] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
  await child.exited;
  const line = out.split('\n').find((l) => l.startsWith('PROBE '));
  if (!line) throw new Error(`no PROBE line (exit ${child.exitCode})\n${out}\n${err}`);
  return JSON.parse(line.slice(6));
}
