import type { Node } from 'prosemirror-model';
import { isSpeech } from './elements';
import { lineOf, textOf } from './schema';

export interface Unnamed {
  /** The empty name line. */
  id: string;
  isVoiceover: boolean;
  /** The start of what they say. */
  words: string;
}

/** Speeches with nobody's name on them yet. */
export function unnamedSpeakers(doc: Node): Unnamed[] {
  const found: Unnamed[] = [];
  const check = (parent: Node) => {
    parent.forEach((node, _pos, index) => {
      if (node.type.name.startsWith('dual')) return check(node);
      if (node.type.name !== 'line' || lineOf(node).type !== 'character' || textOf(node).trim()) return;
      const next = parent.maybeChild(index + 1);
      if (next?.type.name !== 'line' || !isSpeech(lineOf(next).type)) return;
      found.push({ id: lineOf(node).id, isVoiceover: lineOf(node).vo, words: textOf(next) });
    });
  };
  check(doc);
  return found;
}
