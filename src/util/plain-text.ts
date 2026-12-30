/**
 * One test for a name or a path that a request supplies: does it hold a control character? C0 (U+0000 to U+001F), DEL,
 * and the three line breaks outside that range: U+0085 (next line), U+2028 and U+2029 (line and paragraph separator).
 * Always given the value as it arrived, never a trimmed copy, so one at the start or the end counts too.
 */
const CONTROL = /[\u0000-\u001f\u007f\u0085\u2028\u2029]/;

export function hasControlCharacter(value: string): boolean {
  return CONTROL.test(value);
}
