import type { Node } from 'prosemirror-model';
import { isSpeech } from '../script/elements';
import { eachLine, parseHeading } from '../script/scenes';
import { lineOf, textOf } from '../script/schema';
import type { Problem } from './kinds';

export interface Unnamed {
  /** The empty Character line. */
  id: string;
  /** What they say. */
  words: string;
  isVoiceover: boolean;
}

/** Speeches with nobody's name on them yet. */
export function unnamedSpeakers(doc: Node): Unnamed[] {
  const found: Unnamed[] = [];
  const look = (parent: Node) => {
    parent.forEach((node, _pos, index) => {
      if (node.type.name.startsWith('dual')) return look(node);
      if (node.type.name !== 'line' || lineOf(node).type !== 'character' || textOf(node).trim()) return;
      const next = parent.maybeChild(index + 1);
      if (next?.type.name !== 'line' || !isSpeech(lineOf(next).type)) return;
      found.push({ id: lineOf(node).id, words: textOf(next).trim(), isVoiceover: lineOf(node).vo });
    });
  };
  look(doc);
  return found;
}

/** Details you haven't given yet. Scripter never fills these in by itself. */
export function checkMissing(doc: Node): Problem[] {
  const problems = unnamedSpeakers(doc).map(
    ({ id, words, isVoiceover }): Problem => ({
      kind: 'missing',
      subject: 'speaker',
      line: id,
      message: isVoiceover ? 'Whose voiceover is this?' : 'Who’s speaking here?',
      words,
      always: 'Speeches With No Name',
      fixes: [],
      needsName: true,
    }),
  );

  const headings: { line: Node; time: string }[] = [];
  eachLine(doc, (line) => {
    if (lineOf(line).type !== 'scene' || !textOf(line).trim()) return;
    const { prefix, location, time } = parseHeading(textOf(line));
    if (location) headings.push({ line, time });
    else if (prefix) problems.push(about(line, 'where', 'This heading doesn’t say where it is', 'Headings With No Place'));
  });
  // Only when your other headings say, so it's more likely to be one you've missed.
  if (headings.some(({ time }) => time)) {
    for (const { line, time } of headings) {
      if (time) continue;
      problems.push({
        ...about(line, 'when', 'This heading doesn’t say what time it is', 'Headings With No Time of Day'),
        fixes: ['DAY', 'NIGHT'].map((name) => ({ name, do: 'end', text: ` - ${name}` })),
      });
    }
  }
  return problems;
}

const about = (line: Node, subject: string, message: string, always: string): Problem => ({
  kind: 'missing', subject, line: lineOf(line).id, message, words: textOf(line).trim(), always, fixes: [],
});
