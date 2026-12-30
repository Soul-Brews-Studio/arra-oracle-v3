/**
 * An embedder for tests, on a free port of this machine, that speaks as Ollama does. What it calls meaning is the words of a text, each counted in one of 768 places, with a small
 * dictionary in which words of two languages are one thing. So a note is also found in the other language, and every machine gets the same numbers.
 */
const PLACES = 768;
const SAME = [
  ['key', 'กุญแจ'], ['spare', 'สำรอง'], ['mother', 'mum', 'mom', 'แม่'], ['allergic', 'allergy', 'แพ้'], ['shrimp', 'prawn', 'กุ้ง'], ['crab', 'ปู'], ['ladder', 'บันได'],
  ['house', 'home', 'บ้าน'], ['dentist', 'หมอฟัน'], ['wifi', 'ไวไฟ'], ['meeting', 'ประชุม'], ['car', 'รถ'], ['doctor', 'หมอ'], ['cat', 'แมว'], ['tree', 'ต้นไม้'], ['water', 'น้ำ'],
];
const ONE = new Map(SAME.flatMap(([first, ...others]) => others.map((word) => [word, first!] as const)));
const SMALL = new Set('a an the is are was were of to in on at for from with and or not my your our what which who when where why how do does did it this that อยู่ ที่ ไหน อะไร ของ กับ และ เป็น มี ไม่ ให้ ได้'.split(' '));
const words = new Intl.Segmenter('th', { granularity: 'word' });

const placeOf = (word: string) => { let n = 2166136261; for (const c of word) n = Math.imul(n ^ c.codePointAt(0)!, 16777619) >>> 0; return n % PLACES; };

/** The numbers of a text: texts without a word in common are as far from each other as can be. */
export function meaningOf(text: string): number[] {
  const out = Array.from({ length: PLACES }, () => 0);
  const bare = text.replace(/^(?:task: search result \| query|title: none \| text): /, '').replace(/^title: (.*?) \| text: /, '$1 ').toLowerCase().normalize('NFC');
  for (const { segment, isWordLike } of words.segment(bare)) {
    const word = segment.length > 3 ? segment.replace(/s$/, '') : segment;
    if (isWordLike && !SMALL.has(word)) out[placeOf(ONE.get(word) ?? word)]! += 1;
  }
  const size = Math.hypot(...out);
  return size ? out.map((n) => n / size) : out.map(() => 1 / Math.sqrt(PLACES));
}

export interface MadeUpEmbedder {
  url: string;
  /** Every text it was given, in order. */
  given: string[];
  /** It answers with an error while this is true. */
  down: boolean;
  /** While this is true nobody is answered; `waiting` is how many wait. */
  held: boolean;
  waiting: number;
  /** So many ms it takes for each request. */
  slow: number;
  /** The names of its models. */
  models: string[];
  /** It answers with an error when one of the texts has this word in it. */
  refuses?: string;
  stop(): void;
}

/** Its model has the name of the one the limits were measured with (`embeddinggemma`): not the numbers of that model, only its name. */
export function madeUpEmbedder(model = 'embeddinggemma:made-up'): MadeUpEmbedder {
  const given: string[] = [];
  const server = Bun.serve({
    port: 0, hostname: '127.0.0.1',
    async fetch(request) {
      self.waiting++;
      while (self.held) await Bun.sleep(5);
      self.waiting--;
      if (self.down) return new Response('gone', { status: 500 });
      if (new URL(request.url).pathname === '/api/tags') return Response.json({ models: self.models.map((name) => ({ name })) });
      const { input } = await request.json() as { input: string | string[] }, texts = [input].flat();
      if (self.slow) await Bun.sleep(self.slow);
      if (self.refuses && texts.some((text) => text.includes(self.refuses!))) return new Response('that text not', { status: 500 });
      given.push(...texts);
      return Response.json({ embeddings: texts.map(meaningOf) });
    },
  });
  const self: MadeUpEmbedder = {
    url: `http://127.0.0.1:${server.port}`, given, down: false, held: false, waiting: 0, slow: 0, models: [model], stop: () => { server.stop(true); },
  };
  return self;
}
