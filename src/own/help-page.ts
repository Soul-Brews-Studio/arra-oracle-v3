/**
 * `arra help`: the words of an own arra, in twelve lines that fit a small window. Shown before there is one, too, so nothing is opened for it and no folder
 * is looked into.
 */
import path from 'node:path';
import { agentLine } from './agent-line.ts';
import { line, say, typed } from './say.ts';

export function helpPage(arra: { root: string; apart: boolean }): void {
  say(line('arra', 'what I know; then ask me, line by line'),
    line('arra ~/notes', 'I read this folder, now and whenever it changed'),
    line('arra "where is the key"', 'what your notes say, or that they say nothing'),
    line('arra remember "..."', `I keep it in ${typed(path.join(arra.root, 'told'))}. Also: จำไว้ว่า ...`),
    line('arra forget that', 'takes back what you told me last'),
    line('arra forget ~/notes', 'I read this folder no more, and forget its notes'),
    line('arra again', 'a new index from all files. --back: the old one'),
    line('arra pack ~/notes', 'one file for another machine. There: arra <file>'),
    line('arra friend', 'how far you can trust me, measured here'),
    'I never write into your folders. What I take out is put aside, and I say where.',
    agentLine(arra),
    'The older commands, for a server and for programs: arra --help');
}
