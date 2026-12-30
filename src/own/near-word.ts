/** Is a word nearly another one? `agian` is again, `serch` is search. A slip is a letter that is wrong, missing or too many, or two in the wrong order. */
export function slips(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const wrong = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i]![j] = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + wrong);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i]![j] = Math.min(rows[i]![j]!, rows[i - 2]![j - 2]! + 1);
    }
  }
  return rows[a.length]![b.length]!;
}

const sorted = (word: string) => [...word].sort().join('');
/** One slip in five or six letters, two in more. Too many words of four letters are one letter apart (wine, mine): there only two in the wrong order count. */
function isNear(word: string, name: string): boolean {
  const letters = Math.max(word.length, name.length);
  if (letters < 4 || Math.abs(word.length - name.length) > 2) return false;
  if (letters === 4) return sorted(word) === sorted(name) && slips(word, name) === 1;
  return slips(word, name) <= (letters < 7 ? 1 : 2);
}

/** The one with the fewest slips, the first of two that are equal. */
export function nearest(word: string, names: readonly string[]): string | undefined {
  const near = names.filter((name) => isNear(word, name));
  return near.sort((a, b) => slips(word, a) - slips(word, b))[0];
}
