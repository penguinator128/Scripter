declare module 'nspell' {
  interface Dictionary {
    correct(word: string): boolean;
    suggest(word: string): string[];
  }
  export default function nspell(rules: string, words: string): Dictionary;
}
