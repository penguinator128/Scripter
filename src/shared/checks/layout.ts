import type { Node } from 'prosemirror-model';
import { elementChoices, type ElementType, isSpeech } from '../script/elements';
import { parseHeading } from '../script/scenes';
import { lineOf, textOf } from '../script/schema';
import type { Fix, Problem } from './kinds';

/** Characters Courier Prime can print. A test checks this against the font itself. */
const printable =
  /^[\n\u0020-\u007e\u00a0-\u0137\u0139-\u0148\u014a-\u017e\u0192\u0218-\u021b\u0237\u02c6-\u02c7\u02d8-\u02dd\u0326\u0394\u03a9\u03bc\u03c0\u1e80-\u1e85\u1ef2-\u1ef3\u2011\u2013-\u2014\u2018-\u201a\u201c-\u201e\u2020-\u2022\u2026\u2030\u2032-\u2033\u2039-\u203a\u2044\u2074\u20a3\u20a9\u20ac\u2122\u2202\u220f\u2211-\u2212\u2215\u221a\u221e\u222b\u2248\u2260\u2264-\u2265\u25ca\ufb01-\ufb02]$/u;

export function unprintable(text: string): string[] {
  return [...new Set(text)].filter((character) => !printable.test(character));
}

/** Whether you've written about a scene, so taking its heading out would lose something. */
const hasDetails = (line: Node) => {
  const { scene } = lineOf(line);
  return scene !== null && Boolean(scene.synopsis || scene.notes || scene.label || scene.status || scene.tags.length);
};
const nameOf = (type: ElementType) => elementChoices.find(({ choice }) => choice === type)!.name;

const add = (problems: Problem[], line: Node, subject: string, message: string, always: string, ...fixes: Fix[]) =>
  void problems.push({ kind: 'layout', subject, line: lineOf(line).id, message, words: textOf(line).trim(), always, fixes });
const makeAction: Fix = { name: 'Make It Action', do: 'element', type: 'action' };

/** Points out layout slips. It never changes anything, and never judges the writing. */
export function checkLayout(doc: Node): Problem[] {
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
  return problems.sort((a, b) => order.get(a.line!)! - order.get(b.line!)!);
}

function checkLines(lines: Node[], isLast: boolean, problems: Problem[]): void {
  for (const line of lines) {
    const { type } = lineOf(line);
    const text = textOf(line);
    if (!text.trim() || (type === 'parenthetical' && /^\(\s*\)$/.test(text))) {
      // An empty last line is just where you're about to type.
      if (isLast) continue;
      const takeOut: Fix[] = hasDetails(line) ? [] : [{ name: 'Take It Out', do: 'remove' }];
      add(problems, line, 'empty', `This ${nameOf(type)} is empty`, 'Empty Lines', ...takeOut);
      continue;
    }
    if (type === 'scene' && !parseHeading(text).prefix) {
      add(
        problems, line, 'prefix', 'This heading doesn’t start with INT. or EXT.', 'Headings Without INT. or EXT.',
        { name: 'INT.', hint: 'It’s inside', do: 'start', text: 'INT. ' },
        { name: 'EXT.', hint: 'It’s outside', do: 'start', text: 'EXT. ' },
      );
    }
    const missing = unprintable(text);
    if (missing.length > 0) {
      const what = missing.join(' ');
      add(problems, line, `print ${what}`, `Courier Prime can’t print ${what}`, what);
    }
  }
}

function checkSpeech(lines: Node[], problems: Problem[]): void {
  lines.forEach((line, index) => {
    const { type } = lineOf(line);
    if (!textOf(line).trim()) return;
    const before = lines[index - 1] && lineOf(lines[index - 1]!).type;
    const after = lines[index + 1] && lineOf(lines[index + 1]!).type;
    if (type === 'character' && !isSpeech(after)) {
      add(
        problems, line, 'silent', 'This character has no dialogue', 'Characters With No Dialogue',
        { name: 'Add a Dialogue Line', do: 'add', type: 'dialogue' },
        makeAction,
      );
    }
    if (isSpeech(type) && before !== 'character' && !isSpeech(before)) {
      add(
        problems, line, 'nobody', `This ${nameOf(type)} has no character above it`, 'Speech With No Character Above It',
        { name: 'Add a Character Line', do: 'add', type: 'character' },
        makeAction,
      );
    }
    if (type === 'parenthetical' && after !== 'dialogue') {
      add(
        problems, line, 'trailing', 'This parenthetical has no dialogue after it', 'Parentheticals With Nothing After Them',
        { ...makeAction, hint: 'It moves to the far left, and keeps its brackets' },
      );
    }
  });
}
