/**
 * A question, and the notes that answer it, in five steps: the search finds notes (search.ts); what each of them says is
 * laid beside the question and gets a tone (weigh.ts, voice.ts); the nearest one is taken, a sure one before all others;
 * what was written later about the same thing goes before it or under it (newer-note.ts); others that are as sure follow.
 *
 *   sure     a note says it
 *   unsure   notes that come near, and they are shown as that
 *   nothing  no note comes near. The nearest one is still given, as that and not as an answer, when it is worth a look
 */
import { sqlite } from '@/db/index.ts';
import { modelInUse } from './meaning.ts';
import { ofOneThing } from './newer-note.ts';
import { search, type Results } from './search.ts';
import { isMeasured, saidAs, worthALook, type Tone } from './voice.ts';
import { besideQuestion, bestOfEach, weigh, type Beside } from './weigh.ts';

export { getJson, type Hit } from './search.ts';

export interface Found {
  id: string;
  source: string;
  file: string | null;
  /** The words of it that are shown. */
  line: string;
  told: Beside['told'];
  /** When it was written: midnight where only the day is known. */
  at: number;
  /** The older note about the same thing that this one stands before. */
  before?: Found;
  /** A newer note much like this one. */
  newer?: Found;
}
/** `empty`: nothing was told or read yet. */
export interface Answer { level: Tone; notes: Found[]; by: Results['by'] | 'empty' }

/** `show`: at most so many notes, counting the older or newer one beside the first. */
export async function ask(question: string, show = 3): Promise<Answer> {
  if (!sqlite.query('SELECT 1 FROM oracle_documents LIMIT 1').get()) return { level: 'nothing', notes: [], by: 'empty' };
  const { said, by } = await besideQuestion(question, await search(question));
  const model = by === 'meaning' ? measuredModel() : undefined;
  const all = weigh(said, model), notes = bestOfEach(all);
  const nearest = notes.find(({ tone }) => tone === 'sure') ?? notes.find(({ tone }) => tone === 'unsure');
  if (!nearest) return { level: 'nothing', notes: notes.slice(0, 1).filter(({ signs }) => worthALook(signs, model)).map(foundIn), by };

  const { first, before, newer } = ofOneThing(nearest, all, notes, question, model);
  const shown = [first, before, newer].flatMap((one) => (one ? [one.id] : []));
  const level = saidAs(nearest.tone, { whole: nearest.whole, told: nearest.told !== null }, model);
  const others = notes.filter(({ id, tone }) => (tone === 'sure' || tone === level) && !shown.includes(id)).slice(0, Math.max(0, show - shown.length));
  const top = { ...foundIn(first), ...(before && { before: foundIn(before) }), ...(newer && { newer: foundIn(newer) }) };
  return { level, notes: [top, ...others.map(foundIn)], by };
}

/** Without limits of its own a model finds and orders the notes, and the tone goes by their words. */
function measuredModel(): string | undefined {
  const model = modelInUse();
  return model && isMeasured(model) ? model : undefined;
}

const foundIn = ({ id, source, file, text, told, at }: Beside): Found => ({ id, source, file, line: text, told, at });
