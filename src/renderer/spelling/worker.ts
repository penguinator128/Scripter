/// <reference lib="webworker" />
import nspell from 'nspell';
// The dictionary ships inside the app, so checking works offline and nothing you write is sent anywhere.
import rules from '../../../node_modules/dictionary-en-au/index.aff?raw';
import wordList from '../../../node_modules/dictionary-en-au/index.dic?raw';

export type Request =
  | { kind: 'check'; words: string[] }
  | { kind: 'suggest'; word: string };
export type Reply =
  | { kind: 'checked'; results: [word: string, isRight: boolean][] }
  | { kind: 'suggested'; word: string; suggestions: string[] };

const dictionary = nspell(rules, wordList);
for (const word of ['intercut', 'voiceover', 'subheader', 'offscreen', 'closeup']) dictionary.add(word);

/** The dictionary's own spellings use straight apostrophes. */
const straighten = (word: string) => word.replaceAll('’', "'");

function isRight(word: string): boolean {
  const plain = straighten(word);
  if (dictionary.correct(plain)) return true;
  // Headings and shouting are often in capitals: "LOUNGE" is right because "lounge" is.
  if (plain === plain.toUpperCase()) {
    const lower = plain.toLowerCase();
    return dictionary.correct(lower) || dictionary.correct(lower[0]!.toUpperCase() + lower.slice(1));
  }
  return false;
}

self.onmessage = ({ data }: MessageEvent<Request>) => {
  const reply: Reply =
    data.kind === 'check'
      ? { kind: 'checked', results: data.words.map((word) => [word, isRight(word)]) }
      : {
          kind: 'suggested',
          word: data.word,
          suggestions: dictionary.suggest(straighten(data.word)).slice(0, 6),
        };
  self.postMessage(reply);
};
