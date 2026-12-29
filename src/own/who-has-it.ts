/**
 * Who has the index open. A person can end a program only when they know which one it is, so the system is asked: `lsof` says who has the file open, `ps` how
 * that is called. Of `arra mcp` it is the program that started it which they know, the agent. Where nobody can say (no lsof on this machine, a program of
 * another user) there is no name.
 */
import path from 'node:path';

type Ask = (...program: string[]) => string;
const system: Ask = (...program) => {
  const env = { ...process.env, PATH: `${process.env.PATH ?? ''}:/usr/sbin:/usr/bin:/bin` };
  try { return Bun.spawnSync(program, { env, stderr: 'ignore', timeout: 3000 }).stdout.toString().trim(); } catch { return ''; }
};

interface Program { name: string; script: string; words: string; startedBy: number }
/** A part of an app on a Mac has the app's name, and what runs a script the script's. */
function programOf(pid: number, ask: Ask): Program {
  const [, startedBy = 0, file = ''] = /^(\d+)\s+(.+)$/.exec(ask('ps', '-o', 'ppid=', '-o', 'comm=', '-p', `${pid}`)) ?? [];
  const words = ask('ps', '-o', 'args=', '-p', `${pid}`), name = /([^/]+)\.app\//.exec(file)?.[1] ?? path.basename(file);
  const script = (/^(?:node|bun|deno|python[\d.]*)(?:\.exe)?$/.test(name) && words.split(' ').slice(1).find((word) => /^[^-].*\//.test(word))) || '';
  return { name: path.parse(script).name || name, script, words, startedBy: Number(startedBy) };
}

const SHELL = /^-?(?:sh|bash|dash|zsh|fish|login)$/;
/** This program: installed, from its repo, as the prompt starts it for a line, and as an agent's questions start it. */
const ARRA = /\/(?:arra(?:-cli)?|cli\/src\/(?:cli|commands\/own-(?:line|agent))\.ts)$/;
function agentAbove(pid: number, ask: Ask): string {
  for (let n = 0; pid > 1 && n < 9; n++) {
    const { name, script, startedBy } = programOf(pid, ask);
    if (name && !SHELL.test(name) && !ARRA.test(script)) return name;
    pid = startedBy;
  }
  return 'an agent';
}

/**
 * For the person who wants the index alone: who has it, and what to do. `soon`: they leave by themselves, when an agent has its answer (agent-front.ts), or
 * have left since.
 */
export function openIn(file: string, ask: Ask = system): { said: string; soon: boolean } {
  const pids = ask('lsof', '-t', '--', file).split('\n').map(Number).filter((pid) => pid && pid !== process.pid)
    .filter((pid) => ask('ps', '-o', 'args=', '-p', `${pid}`)); // on a busy machine one can end between the two questions: it has let go
  if (!pids.length) {
    return { said: 'Another program has my index open: an agent (arra mcp), or another window of arra. Quit it, and type this again.', soon: true };
  }
  const all = pids.map((pid) => {
    const { name, script, words, startedBy } = programOf(pid, ask), arra = ARRA.test(script), mcp = arra && words.includes(`${script} mcp`);
    const who = mcp ? agentAbove(startedBy, ask) : arra ? 'another window of arra' : name || 'a program';
    return { arra, soon: script.endsWith('own-agent.ts'), said: `${who} (${mcp ? 'arra mcp, ' : ''}process ${pid})` };
  });
  const names = new Intl.ListFormat('en').format(all.map((one) => one.said)), soon = all.every((one) => one.soon);
  if (soon) return { said: `My index is open for ${names}, which ${all.length > 1 ? 'are' : 'is'} asking me something. Type this again in a moment.`, soon };
  const less = all.every((one) => one.arra) ? `, or end only arra there (kill ${pids.join(' ')})` : '', them = all.length > 1 ? 'them' : 'it';
  return { said: `My index is open in ${names}. Quit ${them}${less}, and type this again.`, soon };
}
