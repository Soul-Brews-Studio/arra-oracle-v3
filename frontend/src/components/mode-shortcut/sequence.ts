/**
 * Arrow-key shortcuts in Studio (Nat 2026-12-21). Pure state machines so they can be tested without a DOM: feed keys, they say
 * when a sequence is complete.
 * - ↑ ↑ ↓ ↓ flips Oracle (simple) ↔ Advanced ("กดบนบนแล้วก็กดล่างล่าง ... มี Animation ระเบิด แล้วก็เปลี่ยนเมนู").
 * - ← → ← → opens or folds the sidebar ("ซ้าย-ขวา ซ้าย-ขวา ก็คือเปิด sidebar ด้านข้างกับปิด sidebar ด้านข้าง", "ต้อง toggle sidebar").
 */
export const MODE_SEQUENCE = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown'] as const;
export const LAYOUT_SEQUENCE = ['ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight'] as const;
/** The keys must come within this many ms of each other, or the sequence starts over. */
export const KEY_GAP_MS = 1500;

export interface SeqState { at: number; last: number }
export const START: SeqState = { at: 0, last: 0 };

/** How much of `pattern` the keys typed so far still match after a wrong key (so ↑ ↑ ↑ ↓ ↓ and ← ← → ← → still count). */
function fallback(pattern: readonly string[], at: number, key: string): number {
  const seen = [...pattern.slice(0, at), key];
  for (let k = Math.min(seen.length, pattern.length - 1); k > 0; k--) {
    if (seen.slice(seen.length - k).every((v, i) => v === pattern[i])) return k;
  }
  return 0;
}

export function stepSequence(state: SeqState, key: string, now: number, pattern: readonly string[] = MODE_SEQUENCE): { state: SeqState; matched: boolean } {
  const fresh = state.at > 0 && now - state.last > KEY_GAP_MS ? START : state;
  if (key === pattern[fresh.at]) {
    const at = fresh.at + 1;
    if (at === pattern.length) return { state: START, matched: true };
    return { state: { at, last: now }, matched: false };
  }
  const at = fallback(pattern, fresh.at, key);
  return { state: at ? { at, last: now } : START, matched: false };
}

/**
 * Whether this key belongs to a sequence that is under way, so the page must not also scroll (Nat 2026-12-21: after ↑ ↑ the
 * ↓ ↓ should not move the screen). Held back once `from` keys of the sequence are in.
 */
export function holdsScroll(before: SeqState, after: { state: SeqState; matched: boolean }, from = 2): boolean {
  return before.at >= from && (after.matched || after.state.at > before.at);
}

export type Axis = 'vertical' | 'horizontal';
const TEXT_INPUTS = new Set(['', 'text', 'search', 'email', 'url', 'tel', 'password']);
const ARROW_WIDGETS = '[role=dialog],[aria-modal=true],[role=combobox],[aria-autocomplete],[role=listbox],[role=menu],[role=radiogroup],[role=slider],[role=spinbutton],[role=tree],[role=grid]';

/**
 * Whether the focused element uses the arrows of this axis itself, so the shortcut must leave them alone.
 * - A text area, a select, an editable block, a dialog (the ⌘K palette), a list / menu / radio group / slider: both axes.
 * - A one-line text box (the Search box has the focus when the page opens): ↑ ↓ do nothing there, so ↑ ↑ ↓ ↓ still works;
 *   ← → move the caret, so ← → ← → does not. (2026-12-21: the Search box's autofocus swallowed every ↑ ↑ ↓ ↓.)
 * - A tab row: its ← → are its own; ↑ ↓ are free.
 */
export function arrowsBusy(el: EventTarget | null, axis: Axis): boolean {
  if (!el || typeof (el as HTMLElement).tagName !== 'string') return false;
  const node = el as HTMLElement;
  const tag = node.tagName.toLowerCase();
  if (tag === 'textarea' || tag === 'select' || node.isContentEditable === true) return true;
  const inside = (sel: string) => typeof node.closest === 'function' && node.closest(sel) !== null;
  if (inside(ARROW_WIDGETS)) return true;
  if (tag === 'input') {
    const type = (node.getAttribute?.('type') ?? '').toLowerCase();
    if (!TEXT_INPUTS.has(type) || node.hasAttribute?.('list')) return true;
    return axis === 'horizontal';
  }
  // the menu rows move with the arrows (arrow-nav.ts): ← → in the header rows, ↑ ↓ in the sidebar list
  if (inside('[role=tablist],[data-arrow-nav=x]')) return axis === 'horizontal';
  if (inside('[data-arrow-nav=y]')) return axis === 'vertical';
  return false;
}
