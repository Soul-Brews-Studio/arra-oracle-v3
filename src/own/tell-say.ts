/** `remember ...`, as a person reads it. */
import { REPO_ROOT } from '@/config.ts';
import { guard } from './app.ts';
import { bringUpToDate } from './read-say.ts';
import { at, faint, say } from './say.ts';
import { tell } from './tell.ts';

export async function tellCommand(text: string): Promise<number> {
  const { file, again } = tell(text);
  await guard();
  await bringUpToDate(REPO_ROOT, false, 'I find this note when it is done');
  say(...(again ? [`I have that already: ${at(file)}`] : ['Kept.', faint(`   ${at(file)}`)]));
  return 0;
}
