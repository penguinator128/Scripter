import type { Node } from 'prosemirror-model';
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

interface LinkInLine {
  shot: string;
  from: number;
  to: number;
  text: string;
}
const known = new WeakMap<Node, LinkInLine[]>();

/** The links in one line. They're remembered until it changes, so typing in a long script stays quick. */
export function linksInLine(line: Node): LinkInLine[] {
  const before = known.get(line);
  if (before) return before;
  const links: LinkInLine[] = [];
  line.forEach((node, from) => {
    const [to, text] = [from + node.nodeSize, node.text ?? '\n'];
    for (const { type, attrs } of node.marks) {
      if (type.name !== 'shot') continue;
      const shot = attrs.id as string;
      const last = links.findLast((one) => one.shot === shot);
      // Part of it might be in bold, or linked to another shot too, but it's still one link.
      if (last?.to === from) Object.assign(last, { to, text: last.text + text });
      else links.push({ shot, from, to, text });
    }
  });
  known.set(line, links);
  return links;
}

/** Every shot's words, in the order they come in the script. */
export function linkedWords(doc: Node): Map<string, LinkedWords[]> {
  const words = new Map<string, LinkedWords[]>();
  let speaker = '';
  eachLine(doc, (line, pos) => {
    const { id, type } = lineOf(line);
    if (type === 'character') speaker = characterName(textOf(line));
    else if (type !== 'dialogue' && type !== 'parenthetical') speaker = '';
    for (const { shot, from, to, text } of linksInLine(line)) {
      if (!text.trim()) continue;
      const found = { from: pos + 1 + from, to: pos + 1 + to, text, line: id, speaker: type === 'character' ? '' : speaker };
      words.set(shot, [...(words.get(shot) ?? []), found]);
    }
  });
  return words;
}
