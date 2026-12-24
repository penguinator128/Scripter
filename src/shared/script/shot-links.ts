import type { Node } from 'prosemirror-model';
import { markedWords } from './marked-words';
import { characterName, eachLine } from './scenes';
import { lineOf, textOf } from './schema';

// Words in the script that happen at the same time as a shot. They're marked where they are, so
// whatever you change in the script is what the shot list shows.

/** Some words in one line that a shot is linked to. */
export interface LinkedWords {
  from: number;
  to: number;
  text: string;
  line: string;
  /** Who says them, or nothing when nobody does. */
  speaker: string;
}

/** The words in one line that are linked to a shot, by the shot's ID. */
export const linksInLine = markedWords('shot');

/** Every shot's words, in the order they come in the script. */
export function linkedWords(doc: Node): Map<string, LinkedWords[]> {
  const words = new Map<string, LinkedWords[]>();
  let speaker = '';
  eachLine(doc, (line, pos) => {
    const { type } = lineOf(line);
    if (type === 'character') speaker = characterName(textOf(line));
    else if (type !== 'dialogue' && type !== 'parenthetical') speaker = '';
    for (const { id: shot, from, to, text } of linksInLine(line)) {
      if (!text.trim()) continue;
      const found = { from: pos + 1 + from, to: pos + 1 + to, text, line: line.attrs.id as string, speaker: type === 'character' ? '' : speaker };
      words.set(shot, [...(words.get(shot) ?? []), found]);
    }
  });
  return words;
}
