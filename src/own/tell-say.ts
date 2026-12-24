/**
 * `remember ...`, as a person reads it: first that it is kept, and where. Only then the rest of arra is loaded and the index asked to read it, and when that
 * cannot be, one line says why and what to type. When the file could not be written the words are printed again: they may be nowhere else.
 */
import { ownPlace } from './place-and-day.ts';
import { at, faint, say } from './say.ts';
import { tell } from './tell.ts';
import { trouble, whyNotWritten } from './trouble.ts';

export async function tellCommand(text: string): Promise<number> {
  if (!text.trim()) { say('There were no words to keep. Type it like this: arra remember "The spare key is with Muai."'); return 1; }
  let kept: ReturnType<typeof tell>;
  try { kept = tell(text); } catch (error) {
    say(`I could NOT keep that. ${whyNotWritten(error)}`, 'Here are your words again, so that they are not lost:', '', text.trim());
    return 1;
  }
  say(...(kept.again ? [`I have that already: ${at(kept.file)}`] : ['Kept.', faint(`   ${at(kept.file)}`)]));
  try {
    const [{ told }, { guard }, { bringUpToDate }] = await Promise.all([import('./forget.ts'), import('./app.ts'), import('./read-say.ts')]);
    told(kept.file);
    await guard();
    await bringUpToDate(ownPlace(), false, 'I find this note when it is done');
  } catch (error) { say(faint(`(I do not find it yet. ${trouble(error, 'I read it at your next question.')})`)); }
  return 0;
}
