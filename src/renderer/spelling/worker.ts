/// <reference lib="webworker" />
import nspell, { type Dictionary } from 'nspell';
import { closestFirst } from './closest';

export type Language = 'au' | 'gb' | 'us';
export type Request =
  /** Always sent first. */
  | { kind: 'use'; language: Language }
  | { kind: 'check'; words: string[] }
  | { kind: 'suggest'; word: string };
export type Reply =
  | { kind: 'checked'; results: [word: string, isRight: boolean][] }
  | { kind: 'suggested'; word: string; suggestions: string[] };

// The dictionaries ship inside the app, so checking works offline and nothing you write is sent
// anywhere. Only the one you use is loaded.
const files: Record<Language, () => Promise<{ default: string }[]>> = {
  au: () =>
    Promise.all([
      import('../../../node_modules/dictionary-en-au/index.aff?raw'),
      import('../../../node_modules/dictionary-en-au/index.dic?raw'),
    ]),
  gb: () =>
    Promise.all([
      import('../../../node_modules/dictionary-en-gb/index.aff?raw'),
      import('../../../node_modules/dictionary-en-gb/index.dic?raw'),
    ]),
  us: () =>
    Promise.all([
      import('../../../node_modules/dictionary-en/index.aff?raw'),
      import('../../../node_modules/dictionary-en/index.dic?raw'),
    ]),
};

/** What people making films write, and everyday dictionaries leave out. */
const filmWords = [
  'intercut', 'voiceover', 'subheader', 'offscreen', 'closeup', 'logline', 'backlit', 'timelapse', 'fisheye', 'steadicam', 'gimbal', 'foley',
  'VO', 'SFX', 'VFX', 'FX', 'POV', 'MCU', 'MWS', 'WS', 'EWS', 'OTS', 'BTS',
];

async function load(language: Language): Promise<Dictionary> {
  const [rules, words] = await files[language]();
  const dictionary = nspell(rules!.default, words!.default);
  for (const word of filmWords) dictionary.add(word);
  return dictionary;
}

let dictionary: Promise<Dictionary>;

/** The dictionary's own spellings use straight apostrophes. */
const straighten = (word: string) => word.replaceAll('’', "'");

function isRight(word: string, dictionary: Dictionary): boolean {
  const plain = straighten(word);
  if (dictionary.correct(plain)) return true;
  // Headings and shouting are often in capitals: "LOUNGE" is right because "lounge" is.
  if (plain === plain.toUpperCase()) {
    const lower = plain.toLowerCase();
    return dictionary.correct(lower) || dictionary.correct(lower[0]!.toUpperCase() + lower.slice(1));
  }
  return false;
}

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  if (data.kind === 'use') {
    dictionary = load(data.language);
    return;
  }
  const ready = await dictionary;
  const reply: Reply =
    data.kind === 'check'
      ? { kind: 'checked', results: data.words.map((word) => [word, isRight(word, ready)]) }
      : { kind: 'suggested', word: data.word, suggestions: closestFirst(data.word, ready.suggest(straighten(data.word))).slice(0, 6) };
  self.postMessage(reply);
};
