import type { Node } from 'prosemirror-model';
import { characterName, eachLine, saysVoiceover, type Scene } from './scenes';
import { lineOf, textOf } from './schema';

/** Everything somebody says before anything else happens. */
export interface Speech {
  name: string;
  isVoiceover: boolean;
  /** The line with their name on it. */
  cue: string;
  scene: Scene | undefined;
  /** What they say, without the directions in brackets. */
  lines: { id: string; text: string }[];
}

/** Every speech in the script, in order. */
export function listSpeeches(doc: Node, scenes: Scene[]): Speech[] {
  const speeches: Speech[] = [];
  let speech: Speech | null = null;
  let index = -1;
  eachLine(doc, (line, pos) => {
    while (scenes[index + 1] && scenes[index + 1]!.from <= pos) index++;
    const { id, type } = lineOf(line);
    const text = textOf(line);
    if (type === 'character') {
      speech = { name: characterName(text), isVoiceover: saysVoiceover(line), cue: id, scene: scenes[index], lines: [] };
      speeches.push(speech);
    } else if (type === 'dialogue') {
      if (text.trim()) speech?.lines.push({ id, text });
    } else if (type !== 'parenthetical') speech = null;
  });
  return speeches;
}

export const countWords = (text: string) => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
