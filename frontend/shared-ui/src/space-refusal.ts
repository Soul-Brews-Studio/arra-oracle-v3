/**
 * The server keeps the chosen space to itself: it is private, and this browser sends no token for it or a wrong one. Every path
 * answers 400 then (src/middleware/tenant.ts), so no page has anything to draw. space.ts shows this file the answers to the reads
 * every visit begins with; Studio's gate (BackendGate) says why, and gives the way back.
 *
 * Refused from the start, it stands until the page is loaded again: picking a space and saving a token both do that. Refused later
 * (the server has a new token, or another tab took it away) the pages are open already, with what a person has typed on them: they stay,
 * and it ends with the first good answer. What this browser keeps of the answers goes either way: it was for who has the token.
 */
import { useSyncExternalStore } from 'react';
import { forgetAnswers } from './cache';

/** `closed`: no token this person could type opens it. The server has none for the space, or the stored name is no name of a space. */
export type RefusalReason = 'no-token' | 'wrong-token' | 'closed';
/**
 * `space` is '' for the server's default space, where that one asks for a token too. `words` is the server's own sentence.
 * `late`: the server had already answered well on this page load.
 */
export interface SpaceRefusal { space: string; reason: RefusalReason; words: string; late: boolean }

/** The server's sentences. tests/unit/middleware/studio-knows-refusals.test.ts asks the server's own code for them. */
const SENTENCES: Array<[RegExp, RefusalReason]> = [
  [/^tenant token required$/, 'no-token'],
  [/^invalid tenant token$/, 'wrong-token'],
  [/^(?:private space ".*" has no token configured|invalid tenant id$|invalid tenant token config)/, 'closed'],
];

/** Null for any other sentence: that 400 is about the one request, not about the space. */
export const refusalReason = (words: unknown): RefusalReason | null =>
  (typeof words === 'string' && SENTENCES.find(([sentence]) => sentence.test(words))?.[1]) || null;

let refusal: SpaceRefusal | null = null;
/** The server has answered a read of the chosen space well since this page was loaded. */
let wasOpen = false;
/** Answers come back in any order. `asked` counts the requests that left, `last` is the one heard last: what an older one brings is old. */
let asked = 0;
let last = 0;
const listeners = new Set<() => void>();
const say = (now: SpaceRefusal | null): void => { refusal = now; listeners.forEach((tell) => tell()); };
const stands = (): boolean => refusal !== null && !refusal.late;

/**
 * Called when a request leaves; what it gives back hears the answer. It reads a copy, so the page still gets its answer whole, after the
 * gate has heard. `openToAll`: the server answers this path without a token too, so a good answer there does not say that the space is open.
 */
export function hearAnswerOf(space: string, openToAll: boolean): (answer: Response) => Promise<Response> {
  const turn = (asked += 1);
  return async (answer) => {
    if (answer.headers.has('X-Gateway-Service')) return answer; // what another server said, handed on (src/gateway/proxy.ts)
    const good = answer.ok && !openToAll;
    const words: unknown = answer.status === 400 ? await answer.clone().json().then((body) => body?.error, () => null) : null;
    const reason = refusalReason(words);
    if ((!good && !reason) || turn < last || stands()) return answer;
    last = turn;
    if (reason) {
      void forgetAnswers();
      say({ space, reason, words: words as string, late: wasOpen });
    } else {
      wasOpen = true;
      if (refusal) say(null);
    }
    return answer;
  };
}

export const spaceRefusal = (): SpaceRefusal | null => refusal;

function subscribe(tell: () => void): () => void {
  listeners.add(tell);
  return () => { listeners.delete(tell); };
}

export const useSpaceRefusal = (): SpaceRefusal | null => useSyncExternalStore(subscribe, spaceRefusal, spaceRefusal);
