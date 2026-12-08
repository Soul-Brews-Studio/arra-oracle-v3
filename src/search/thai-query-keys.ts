// Entity keys for the Thai part of a search query. A Thai run has no spaces, so the query word loop in
// entity-ranking.ts sees "ฝนตกที่เชียงใหม่" as one word and its key never equals an entity's. The run is cut into
// words by Intl.Segmenter (fast, built in; the OpenThai model never runs on the search path) and every run of 1-4
// adjacent words becomes a candidate key: เชียง+ใหม่ -> เชียงใหม่ meets the LOCATION the NER worker linked.
import { entityKey } from './entity-key.ts';

const MAX_WORDS_PER_KEY = 4;
const MAX_THAI_KEYS = 48;
const THAI_RUN = /[ก-๛]+/g;
const segmenter = new Intl.Segmenter('th', { granularity: 'word' });

export function thaiQueryKeys(query: string): string[] {
  const keys = new Set<string>();
  for (const run of query.normalize('NFKC').match(THAI_RUN) ?? []) {
    const words = [...segmenter.segment(run)].filter((s) => s.isWordLike).map((s) => s.segment);
    for (let n = MAX_WORDS_PER_KEY; n >= 1; n--) {
      for (let i = 0; i + n <= words.length; i++) {
        const key = entityKey(words.slice(i, i + n).join(''));
        if ([...key].length >= 2) keys.add(key);
      }
    }
  }
  return [...keys].slice(0, MAX_THAI_KEYS);
}
