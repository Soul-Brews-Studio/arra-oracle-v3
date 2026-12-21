/**
 * ↑ ↑ ↓ ↓ flips Studio between Oracle (simple) and Advanced (Nat 2026-12-21: "กดบนบนแล้วก็กดล่างล่าง ... มี Animation ระเบิด แล้วก็
 * เปลี่ยนเมนู"). Pure state machine so it can be tested without a DOM: feed it keys, it says when the sequence is complete.
 */
export const MODE_SEQUENCE = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown'] as const;
/** The keys must come within this many ms of each other, or the sequence starts over. */
export const KEY_GAP_MS = 1500;

export interface SeqState { at: number; last: number }
export const START: SeqState = { at: 0, last: 0 };

export function stepSequence(state: SeqState, key: string, now: number): { state: SeqState; matched: boolean } {
  const fresh = state.at > 0 && now - state.last > KEY_GAP_MS ? START : state;
  if (key === MODE_SEQUENCE[fresh.at]) {
    const at = fresh.at + 1;
    if (at === MODE_SEQUENCE.length) return { state: START, matched: true };
    return { state: { at, last: now }, matched: false };
  }
  // a wrong key starts over, but may itself be the first key of a new try (↑ ↑ ↑ ↓ ↓ still counts)
  if (key === MODE_SEQUENCE[0]) return { state: fresh.at === 2 ? { at: 2, last: now } : { at: 1, last: now }, matched: false };
  return { state: START, matched: false };
}

/** Typing in a field, or moving through a list / radio group / menu / tab row with the arrows, never triggers it. */
export function isTypingTarget(el: EventTarget | null): boolean {
  if (!el || typeof (el as HTMLElement).tagName !== 'string') return false;
  const node = el as HTMLElement;
  const tag = node.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || node.isContentEditable === true) return true;
  return typeof node.closest === 'function' && node.closest('[role=listbox],[role=radiogroup],[role=menu],[role=tablist],[role=slider]') !== null;
}

/**
 * Whether this key belongs to a sequence that is under way, so the page must not also scroll (Nat 2026-12-21: after ↑ ↑ the
 * ↓ ↓ should not move the screen). Only the ↓ keys after ↑ ↑ are held back; the ↑ keys still scroll as usual.
 */
export function holdsScroll(before: SeqState, after: { state: SeqState; matched: boolean }): boolean {
  return before.at >= 2 && (after.matched || after.state.at > before.at);
}
