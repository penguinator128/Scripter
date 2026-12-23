import type { Node } from 'prosemirror-model';
import { elementChoices, type ElementType, isSpeech } from './elements';
import { parseHeading } from './scenes';
import { lineOf, textOf } from './schema';

export interface Problem {
  /** The line it's about. */
  id: string;
  message: string;
}

/** Characters Courier Prime can print. A test checks this against the font itself. */
const printable =
  /^[\n\u0020-\u007e\u00a0-\u0137\u0139-\u0148\u014a-\u017e\u0192\u0218-\u021b\u0237\u02c6-\u02c7\u02d8-\u02dd\u0326\u0394\u03a9\u03bc\u03c0\u1e80-\u1e85\u1ef2-\u1ef3\u2011\u2013-\u2014\u2018-\u201a\u201c-\u201e\u2020-\u2022\u2026\u2030\u2032-\u2033\u2039-\u203a\u2044\u2074\u20a3\u20a9\u20ac\u2122\u2202\u220f\u2211-\u2212\u2215\u221a\u221e\u222b\u2248\u2260\u2264-\u2265\u25ca\ufb01-\ufb02]$/u;

export function unprintable(text: string): string[] {
  return [...new Set(text)].filter((character) => !printable.test(character));
}

const nameOf = (type: ElementType) => elementChoices.find(({ choice }) => choice === type)!.name;

/** Points out layout slips. It never changes anything, and never judges the writing. */
export function checkFormatting(doc: Node): Problem[] {
  const problems: Problem[] = [];
  doc.forEach((node, _pos, index) => {
    if (node.type.name === 'line') checkLines([node], index === doc.childCount - 1, problems);
    if (node.type.name === 'dual') {
      node.forEach((side) => {
        const lines: Node[] = [];
        side.forEach((line) => void lines.push(line));
        checkLines(lines, false, problems);
        checkSpeech(lines, problems);
      });
    }
  });

  // Dual dialogue has been checked already, and it separates the speeches on either side.
  let run: Node[] = [];
  doc.forEach((node) => {
    if (node.type.name === 'line') {
      if (lineOf(node).type !== 'note') run.push(node);
    } else {
      checkSpeech(run, problems);
      run = [];
    }
  });
  checkSpeech(run, problems);

  const order = new Map<string, number>();
  doc.descendants((node) => {
    if (node.type.name === 'line') order.set(lineOf(node).id, order.size);
  });
  return problems.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
}

function checkLines(lines: Node[], isLast: boolean, problems: Problem[]): void {
  for (const line of lines) {
    const { id, type } = lineOf(line);
    const text = textOf(line);
    if (!text.trim() || (type === 'parenthetical' && /^\(\s*\)$/.test(text))) {
      // An empty last line is just where you're about to type.
      if (!isLast) problems.push({ id, message: `This ${nameOf(type)} is empty` });
      continue;
    }
    if (type === 'scene') {
      const { prefix, location } = parseHeading(text);
      if (!prefix) problems.push({ id, message: "This heading doesn't start with INT. or EXT." });
      else if (!location) problems.push({ id, message: 'This heading has no location' });
    }
    const missing = unprintable(text);
    if (missing.length > 0) {
      problems.push({ id, message: `Courier Prime can't print ${missing.join(' ')}` });
    }
  }
}

function checkSpeech(lines: Node[], problems: Problem[]): void {
  lines.forEach((line, index) => {
    const { id, type } = lineOf(line);
    if (!textOf(line).trim()) return;
    const before = lines[index - 1] && lineOf(lines[index - 1]!).type;
    const after = lines[index + 1] && lineOf(lines[index + 1]!).type;
    if (type === 'character' && !isSpeech(after)) {
      problems.push({ id, message: 'This character has no dialogue' });
    }
    if (isSpeech(type) && before !== 'character' && !isSpeech(before)) {
      problems.push({ id, message: `This ${nameOf(type)} has no character above it` });
    }
    if (type === 'parenthetical' && after !== 'dialogue') {
      problems.push({ id, message: 'This parenthetical has no dialogue after it' });
    }
  });
}
