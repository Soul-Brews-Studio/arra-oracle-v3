import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, realpathSync } from 'node:fs';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tempDir } from '@tests/_support/temp-dir.ts';

type Registry = {
  plugin: string;
  surface: string;
  cli: string;
  menu: string;
  api: string;
  commands: Array<{ name: string; help: string }>;
};
type Handler = (ctx: { source?: string; args?: string[] | Record<string, unknown> }) => Promise<{ ok: boolean; output?: string; error?: string }>;

const maw = spawnSync('sh', ['-c', 'command -v maw'], { encoding: 'utf8', env: { PATH: process.env.PATH ?? '' } }).stdout.trim();
const root = realpathSync(tempDir('maw-arra-local-install-'));
// The whole environment of maw: nothing of the shell (a MAW_HOME, a plugin folder) reaches it, so it writes under `root` only.
const env = {
  PATH: process.env.PATH ?? '',
  HOME: join(root, 'home'),
  XDG_CONFIG_HOME: join(root, 'xdg-config'),
  XDG_DATA_HOME: join(root, 'xdg-data'),
  LANG: process.env.LANG ?? 'C.UTF-8',
  TERM: process.env.TERM ?? 'dumb',
  NO_COLOR: '1',
};
mkdirSync(env.HOME, { recursive: true });
mkdirSync(env.XDG_CONFIG_HOME, { recursive: true });
mkdirSync(env.XDG_DATA_HOME, { recursive: true });

function run(args: string[]) {
  return spawnSync(maw, args, { cwd: root, env, encoding: 'utf8' });
}

function expectOk(result: ReturnType<typeof run>, command: string) {
  expect(result.status, `${command}\nstderr:\n${result.stderr}`).toBe(0);
  return result.stdout.trim();
}

function parseRegistry(output: string): Registry {
  return JSON.parse(output) as Registry;
}

/** maw installs from a git repository root and tools/maw-plugin is a folder of one: a copy of it becomes a repository of
 *  its own, under `root`. */
function ownRepository() {
  const dir = join(root, 'maw-plugin');
  cpSync(join(import.meta.dir, '../../tools/maw-plugin'), dir, { recursive: true, filter: (path) => !path.endsWith('node_modules') });
  const git = (...args: string[]) => {
    const done = spawnSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@x', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: dir, env, encoding: 'utf8' });
    expect(done.status, `git ${args[0]}: ${done.stderr}`).toBe(0);
    return done.stdout.trim();
  };
  git('init', '-q'); git('add', '-A'); git('commit', '-q', '-m', 'plugin');
  return { dir, commit: git('rev-parse', 'HEAD') };
}

describe.skipIf(!maw)(`maw arra plugin local install integration${maw ? '' : ' (skipped: no maw on PATH)'}`, () => {
  test('installs local arra plugin and shares one command registry between CLI and menu', async () => {
    const { dir, commit } = ownRepository();
    const install = expectOk(run(['plugin', 'install', dir]), 'maw plugin install');
    // one maw names the version it installed, the other the commit
    expect([`installed arra@1.0.0`, `installed arra ${commit}`].filter((line) => install.includes(line)), install).toHaveLength(1);

    const installedEntry = join(env.HOME, '.maw', 'plugins', 'arra', 'index.ts');
    // a real file of this run, not a link to the repo or to a plugin folder of the machine
    expect(realpathSync(installedEntry)).toStartWith(`${root}${sep}`);
    const mod = await import(`${pathToFileURL(installedEntry).href}?${Date.now()}`) as { default: Handler };
    const cliResult = await mod.default({ source: 'cli', args: ['commands'] });
    const menuResult = await mod.default({ source: 'menu', args: {} });
    const cli = parseRegistry(cliResult.output ?? '{}');
    const menu = parseRegistry(menuResult.output ?? '{}');

    expect(cliResult.ok).toBe(true);
    expect(menuResult.ok).toBe(true);
    expect(cli).toMatchObject({ plugin: 'arra', surface: 'cli', cli: 'arra', menu: '/plugins/arra' });
    expect(menu).toMatchObject({ plugin: 'arra', surface: 'menu', cli: 'arra', menu: '/plugins/arra' });
    expect(cli.commands).toEqual(menu.commands);
    expect(cli.commands).toContainEqual(expect.objectContaining({ name: 'commands', help: 'commands' }));
    expect(cli.commands.length).toBeGreaterThan(10);
  }, 30_000);
});
