declare module 'nspell' {
  export interface Dictionary {
    correct(word: string): boolean;
    suggest(word: string): string[];
    add(word: string): Dictionary;
  }
  export default function nspell(rules: string, words: string): Dictionary;
}
