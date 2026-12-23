import type { Node, ResolvedPos } from 'prosemirror-model';
import { type Command, type EditorState, TextSelection, type Transaction } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import {
  type ElementChoice,
  type ElementType,
  type Extension,
  extensions,
  isSpeech,
} from '../../shared/script/elements';
import { lineOf, newId, newLine, textOf } from '../../shared/script/schema';
import { dispatchAlone } from './one-step';

/** What Enter gives you after each element. */
const afterEnter: Record<ElementType, ElementType> = {
  fade: 'scene',
  scene: 'action',
  subheader: 'action',
  intercut: 'action',
  action: 'action',
  character: 'dialogue',
  parenthetical: 'dialogue',
  dialogue: 'action',
  transition: 'scene',
  shot: 'action',
  audio: 'action',
  text: 'action',
  quote: 'action',
  note: 'action',
  general: 'general',
};

/** What Enter turns an empty line into, so pressing it twice gets you out of an element. */
const afterEmptyEnter: Partial<Record<ElementType, ElementType>> = {
  action: 'scene',
  parenthetical: 'dialogue',
  general: 'action',
};

const tabOrder: ElementType[] = ['action', 'character', 'scene', 'transition'];
const tabOrderInSpeech: ElementType[] = ['dialogue', 'parenthetical', 'action', 'character', 'scene'];

const emptyBrackets = /^\(\s*\)?$/;
const transitionText = /^[A-Z][A-Z ]* TO:$|^FADE (OUT|TO BLACK)[.:]?$/;
const fadeInText = /^\s*FADE IN[:.]?$/i;
const intercutText = /^INTERCUT\b[^a-z]*$/;
const headingStart = /^\s*(int|ext|est|int\.?\/ext|ext\.?\/int|i\/e)\.$/i;
const headingStartInCapitals = /^\s*(INT|EXT|INT\/EXT|I\/E) $/;
const headingLike = /^\s*(int|ext|est|int\.?\/ext|ext\.?\/int|i\/e)\./i;
const headingLikeInCapitals = /^\s*(INT|EXT|INT\/EXT|I\/E) /;
const typedVoiceover = /^(.*\S)\s*\(\s*(v\.?\s?o\.?|voice[ -]?over)\s*\)$/i;

/** The script line the cursor is in, or null when something else is selected. */
export function currentLine(state: EditorState): { node: Node; pos: number } | null {
  return lineAround(state.selection.$head);
}

function lineAround($pos: ResolvedPos): { node: Node; pos: number } | null {
  if ($pos.parent.type.name !== 'line') return null;
  return { node: $pos.parent, pos: $pos.before() };
}

function isBlank(line: Node): boolean {
  const text = textOf(line);
  return !text.trim() || (lineOf(line).type === 'parenthetical' && emptyBrackets.test(text));
}

/** Enter finishes a line. With `isAutomatic`, a line such as CUT TO: becomes what it says it is. */
export const enterWith = (isAutomatic: () => boolean): Command => (state, dispatch) => {
  const tr = state.tr;
  if (!state.selection.empty) tr.deleteSelection();
  const { $from } = tr.selection;
  const line = lineAround($from);
  if (!line) return addLineAfterSelection(state, dispatch);

  const { node, pos } = line;
  const { type } = lineOf(node);
  const offset = $from.parentOffset;
  const text = textOf(node);
  const isAtEnd =
    offset === node.content.size ||
    (type === 'parenthetical' && text.slice(offset) === ')' && offset > 0);

  if (isBlank(node)) {
    if (!leaveDual(tr, $from)) {
      if (type === 'dialogue' && isAutomatic()) leaveDirection(tr, pos);
      changeElement(tr, pos, afterEmptyEnter[type] ?? 'action');
    }
    dispatch?.(tr.scrollIntoView());
    return true;
  }

  if (isAtEnd) {
    const noticed = type === 'action' && isAutomatic() ? elementFromText(text.trim()) : null;
    if (noticed) changeElement(tr, pos, noticed);
    let next = afterEnter[noticed ?? type];
    if ($from.depth > 1 && next !== 'dialogue') next = 'dialogue';
    const end = pos + node.nodeSize;
    tr.insert(end, newLine(next));
    tr.setSelection(TextSelection.create(tr.doc, end + 1));
  } else if (offset === 0) {
    // Makes room above, and leaves this line exactly as it was.
    const above = type === 'scene' || type === 'character' ? 'action' : type;
    tr.insert(pos, newLine(above));
  } else {
    const rest = type === 'character' ? 'dialogue' : type === 'scene' ? 'action' : type;
    tr.split($from.pos, 1, [
      { type: node.type, attrs: { id: newId(), type: rest, vo: false, scene: null } },
    ]);
  }
  dispatch?.(tr.scrollIntoView());
  return true;
};

export const enter = enterWith(() => true);

/** With nothing more said after (pause), it's between two parts of a scene, so it goes at the far left. */
function leaveDirection(tr: Transaction, pos: number): void {
  const $pos = tr.doc.resolve(pos);
  const direction = $pos.nodeBefore;
  const index = $pos.index() - 2;
  if ($pos.depth > 0 || index < 0 || direction?.type.name !== 'line' || lineOf(direction).type !== 'parenthetical') return;
  const before = tr.doc.child(index);
  if (isBlank(direction) || before.type.name !== 'line' || lineOf(before).type !== 'dialogue') return;
  tr.setNodeAttribute(pos - direction.nodeSize, 'type', 'action');
}

/** Lines that say what they are once you've finished typing them. */
function elementFromText(text: string): ElementType | null {
  if (fadeInText.test(text)) return 'fade';
  if (transitionText.test(text)) return 'transition';
  return intercutText.test(text) ? 'intercut' : null;
}

/** Somebody's speaking, or has just finished, so brackets on a new line belong to what they say. */
function isInSpeech(state: EditorState, { node, pos }: { node: Node; pos: number }): boolean {
  const { type } = lineOf(node);
  const before = lineBefore(state, pos);
  return type === 'dialogue' || (type === 'action' && before?.type.name === 'line' && isSpeech(lineOf(before).type));
}

/** What a line looks like it is, when that isn't what it is now. "Ask me" offers this instead of doing it. */
export function likelyElement(state: EditorState, line: { node: Node; pos: number }): ElementType | null {
  const { type } = lineOf(line.node);
  const text = textOf(line.node);
  if (text === '(') return isInSpeech(state, line) ? 'parenthetical' : null;
  if (type !== 'action') return null;
  return headingLike.test(text) || headingLikeInCapitals.test(text) ? 'scene' : elementFromText(text.trim());
}

/** Enter while an omitted scene is selected starts a new line after it. */
function addLineAfterSelection(state: EditorState, dispatch?: (tr: Transaction) => void): boolean {
  const { $to } = state.selection;
  if ($to.depth !== 0) return false;
  const tr = state.tr.insert($to.pos, newLine('action'));
  tr.setSelection(TextSelection.create(tr.doc, $to.pos + 1));
  dispatch?.(tr.scrollIntoView());
  return true;
}

/** Enter on an empty last line in dual dialogue moves on to the other side, then out of it. */
function leaveDual(tr: Transaction, $from: ResolvedPos): boolean {
  if ($from.depth < 3) return false;
  const side = $from.node(2);
  if (side.childCount < 2 || $from.index(2) !== side.childCount - 1) return false;
  const isLeft = $from.index(1) === 0;
  const afterDual = $from.after(1);
  const afterSide = $from.after(2);
  tr.delete($from.before(3), $from.after(3));
  if (isLeft) {
    tr.setSelection(TextSelection.near(tr.doc.resolve(tr.mapping.map(afterSide) + 1)));
  } else {
    const end = tr.mapping.map(afterDual);
    tr.insert(end, newLine('action'));
    tr.setSelection(TextSelection.create(tr.doc, end + 1));
  }
  return true;
}

/** Changes one line's element. Brackets come and go with Parenthetical. */
export function changeElement(tr: Transaction, pos: number, choice: ElementChoice): void {
  const node = tr.doc.nodeAt(pos)!;
  const before = lineOf(node).type;
  const type = choice === 'voiceover' ? 'character' : choice;
  tr.setNodeMarkup(pos, null, { ...node.attrs, type, vo: choice === 'voiceover' });
  if (before === type) return;

  const text = textOf(node);
  const start = pos + 1;
  if (before === 'parenthetical') {
    if (text.endsWith(')')) tr.delete(start + text.length - 1, start + text.length);
    if (text.startsWith('(')) tr.delete(start, start + 1);
  } else if (type === 'parenthetical') {
    const isCursorHere = tr.selection.$head.parent === tr.doc.nodeAt(pos);
    const cursor = tr.selection.$head.parentOffset;
    const adds = { before: !text.startsWith('('), after: !text.endsWith(')') };
    if (adds.after) tr.insertText(')', start + text.length);
    if (adds.before) tr.insertText('(', start);
    if (isCursorHere) {
      tr.setSelection(TextSelection.create(tr.doc, start + cursor + (adds.before ? 1 : 0)));
    }
  }
}

/** Changes every selected line to this element. */
export function setElement(choice: ElementChoice): Command {
  return (state, dispatch) => {
    const { from, to } = state.selection;
    const positions: number[] = [];
    state.doc.nodesBetween(from, to, (node, pos) => {
      if (node.type.name === 'line') positions.push(pos);
    });
    if (positions.length === 0) return false;
    const tr = state.tr;
    for (const pos of positions) changeElement(tr, tr.mapping.map(pos), choice);
    dispatch?.(tr.scrollIntoView());
    return true;
  };
}

function lineBefore(state: EditorState, pos: number): Node | null {
  return state.doc.resolve(pos).nodeBefore;
}

/** Tab steps through the elements that make sense here. Shift+Tab goes back. */
export function changeWithTab(direction: 1 | -1): Command {
  return (state, dispatch) => {
    const line = currentLine(state);
    if (!line) return false;
    const { type } = lineOf(line.node);
    const previous = lineBefore(state, line.pos);
    const previousType = previous?.type.name === 'line' ? lineOf(previous).type : undefined;
    const isInSpeech = previousType === 'character' || isSpeech(previousType);
    const order = isInSpeech ? tabOrderInSpeech : tabOrder;
    const index = order.indexOf(type);
    const next = index < 0 ? 0 : (index + direction + order.length) % order.length;
    const tr = state.tr;
    changeElement(tr, line.pos, order[next]!);
    dispatch?.(tr.scrollIntoView());
    return true;
  };
}

/** Backspace at the end of NARRATOR (V.O.) removes the marker first, because that's what you see. */
export const removeVoiceoverMark: Command = (state, dispatch) => {
  const { empty, $head } = state.selection;
  const line = currentLine(state);
  if (!empty || !line || !lineOf(line.node).vo) return false;
  if ($head.parentOffset !== line.node.content.size) return false;
  dispatch?.(state.tr.setNodeAttribute(line.pos, 'vo', false));
  return true;
};

/** Adds (O.S.) and so on after the name of whoever's speaking, swaps it, or takes it off again. */
export function toggleExtension(extension: Extension): Command {
  return (state, dispatch) => {
    const { $from } = state.selection;
    if ($from.parent.type.name !== 'line') return false;
    const parent = $from.node(-1);
    let index = $from.index(-1);
    while (index > 0 && isSpeech(lineOf(parent.child(index)).type) && parent.child(index - 1).type.name === 'line') index--;
    const cue = parent.child(index);
    if (cue.type.name !== 'line' || lineOf(cue).type !== 'character') return false;
    let pos = $from.start(-1);
    for (let i = 0; i < index; i++) pos += parent.child(i).nodeSize;

    const text = textOf(cue);
    const { vo } = lineOf(cue);
    const has = (one: Extension) => text.toUpperCase().includes(one) || (one === '(V.O.)' && vo);
    const isOn = has(extension);
    // V.O., O.S. and O.C. replace each other. CONT'D can follow any of them.
    const wanted = extensions.filter((one) =>
      one === extension ? !isOn : has(one) && (one === "(CONT'D)" || extension === "(CONT'D)"),
    );
    let end = text.length;
    for (;;) {
      const last = extensions.find((one) => text.slice(0, end).trimEnd().toUpperCase().endsWith(one));
      if (!last) break;
      end = text.slice(0, end).trimEnd().length - last.length;
    }
    const isOnlyVoiceover = wanted.length === 1 && wanted[0] === '(V.O.)';
    const ending = isOnlyVoiceover ? '' : wanted.map((one) => ` ${one}`).join('');
    const name = text.slice(0, end).trimEnd().length;
    const tr = state.tr;
    if (ending) tr.insertText(ending, pos + 1 + name, pos + 1 + text.length);
    else if (name < text.length) tr.delete(pos + 1 + name, pos + 1 + text.length);
    dispatch?.(tr.setNodeAttribute(pos, 'vo', isOnlyVoiceover).scrollIntoView());
    return true;
  };
}

/**
 * Notices the element from what you're typing. Returns null when there's nothing to change. Without
 * `isAutomatic`, only the brackets and V.O. marks you type yourself are tidied.
 */
export function elementFromTyping(
  state: EditorState,
  from: number,
  to: number,
  typed: string,
  isAutomatic = true,
): Transaction | null {
  const line = lineAround(state.doc.resolve(from));
  if (!line || from !== to) return null;
  const { type } = lineOf(line.node);
  const offset = from - line.pos - 1;
  const text = textOf(line.node);
  const before = text.slice(0, offset) + typed;

  if (isAutomatic && type === 'action' && (headingStart.test(before) || headingStartInCapitals.test(before))) {
    const tr = state.tr.insertText(typed, from, to);
    changeElement(tr, line.pos, 'scene');
    return tr;
  }

  if (isAutomatic && type === 'action' && offset === text.length && typed === ':' && fadeInText.test(before)) {
    const tr = state.tr.insertText(typed, from, to);
    changeElement(tr, line.pos, 'fade');
    return tr;
  }

  if (isAutomatic && !text && typed === '(' && isInSpeech(state, line)) {
    const tr = state.tr;
    changeElement(tr, line.pos, 'parenthetical');
    return tr;
  }

  // The closing bracket is already there, so typing it just steps past.
  if (type === 'parenthetical' && typed === ')' && text.slice(offset) === ')') {
    return state.tr.setSelection(TextSelection.create(state.doc, from + 1));
  }

  if (type === 'character' && offset === text.length) {
    const name = typedVoiceover.exec(before)?.[1];
    if (name) {
      const tr = state.tr.delete(line.pos + 1 + name.length, from);
      return tr.setNodeAttribute(line.pos, 'vo', true);
    }
  }
  return null;
}

/** Types something, then changes the element to suit as a step of its own. False when there's nothing to change. */
export function typeElement(view: EditorView, from: number, to: number, typed: string, isAutomatic: boolean): boolean {
  const { state } = view;
  const change = elementFromTyping(state, from, to, typed, isAutomatic);
  if (!change) return false;
  if (!change.docChanged) {
    view.dispatch(change);
    return true;
  }
  const words = state.tr.insertText(typed, from, to);
  if (change.docs[1]?.eq(words.doc)) {
    view.dispatch(words);
    const rest = view.state.tr;
    for (const step of change.steps.slice(1)) rest.step(step);
    dispatchAlone(view, rest.scrollIntoView());
  } else dispatchAlone(view, change.scrollIntoView());
  return true;
}

export const insertLineBreak: Command = (state, dispatch) => {
  if (!currentLine(state)) return false;
  dispatch?.(state.tr.replaceSelectionWith(state.schema.nodes.lineBreak!.create()).scrollIntoView());
  return true;
};

/** Puts two neighbouring speeches side by side, or splits them again. */
export const toggleDual: Command = (state, dispatch) => {
  const { $from } = state.selection;
  const block = $from.depth > 0 ? $from.node(1) : state.doc.nodeAt($from.pos);
  if (block?.type.name === 'dual') {
    const pos = $from.depth > 0 ? $from.before(1) : $from.pos;
    const lines: Node[] = [];
    block.forEach((side) => side.forEach((line) => void lines.push(line)));
    const tr = state.tr.replaceWith(pos, pos + block.nodeSize, lines);
    tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1)));
    dispatch?.(tr.scrollIntoView());
    return true;
  }

  const current = speechAt(state.doc, $from.index(0));
  if (!current) return false;
  const next = speechAt(state.doc, current.end);
  const previous = current.start > 0 ? speechAt(state.doc, current.start - 1) : null;
  const pair =
    next?.start === current.end
      ? ([current, next] as const)
      : previous?.end === current.start
        ? ([previous, current] as const)
        : null;
  if (!pair) return false;

  const { dual, dualSide } = state.schema.nodes;
  const linesOf = ({ start, end }: Speech) =>
    Array.from({ length: end - start }, (_, i) => state.doc.child(start + i));
  const from = positionOfChild(state.doc, pair[0].start);
  const to = positionOfChild(state.doc, pair[1].end);
  const tr = state.tr.replaceWith(
    from,
    to,
    dual!.create(null, pair.map((speech) => dualSide!.create(null, linesOf(speech)))),
  );
  tr.setSelection(TextSelection.near(tr.doc.resolve(from + 3)));
  dispatch?.(tr.scrollIntoView());
  return true;
};

interface Speech {
  start: number;
  end: number;
}

function speechAt(doc: Node, index: number): Speech | null {
  const typeAt = (i: number) => {
    const node = i >= 0 && i < doc.childCount ? doc.child(i) : null;
    return node?.type.name === 'line' ? lineOf(node).type : undefined;
  };
  let start = index;
  while (isSpeech(typeAt(start))) start--;
  if (typeAt(start) !== 'character') return null;
  let end = start + 1;
  while (isSpeech(typeAt(end))) end++;
  return end > start + 1 ? { start, end } : null;
}

function positionOfChild(doc: Node, index: number): number {
  let pos = 0;
  for (let i = 0; i < index; i++) pos += doc.child(i).nodeSize;
  return pos;
}
