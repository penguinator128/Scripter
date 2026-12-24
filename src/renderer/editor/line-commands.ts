import type { Node } from 'prosemirror-model';
import { type EditorState, TextSelection, type Transaction } from 'prosemirror-state';
import type { Fix, Problem } from '../../shared/checks';
import { readAround, shape } from '../../shared/cleanup/cleanup';
import { type CleanType, isDirection } from '../../shared/cleanup/rules';
import { castCategory, type Item } from '../../shared/film/items';
import { changeWords } from '../../shared/script/change-words';
import { type ElementChoice, isSpeech } from '../../shared/script/elements';
import { characterName, cueText, findNode, listScenes, locationIn, nameIn, parseHeading } from '../../shared/script/scenes';
import { lineOf, newLine, settingsOf, textOf } from '../../shared/script/schema';
import type { ShotCells } from '../../shared/script/shot-list';
import { changeCells, gatherShots } from '../../shared/script/shots';
import { applyCleanup } from './cleanup-commands';
import { renamePages } from './people-commands';
import { mistakesIn } from './plugins/spelling';
import { changeElement } from './typing';

// Each of these is one change to the script, so Undo reverses it in one step.

/** Remembers to leave something alone, wherever it's asked about. */
export function ignore(state: EditorState, ...keys: string[]): Transaction | null {
  const { ignored } = settingsOf(state.doc);
  const added = keys.filter((key) => !ignored.includes(key));
  return added.length > 0 ? state.tr.setDocAttribute('ignored', [...ignored, ...added]) : null;
}

/** Does something about a problem the checks have found. */
export function applyFix(state: EditorState, problem: Problem, fix: Fix): Transaction | null {
  if (fix.do === 'rename') return rename(state, fix.what, fix.from, fix.to);
  if (fix.do === 'spelling') return correctEverywhere(state, problem.words, fix.to);
  const found = problem.line ? findNode(state.doc, problem.line) : null;
  if (!found) return null;
  const { node, pos } = found;
  const end = pos + node.nodeSize;
  const { tr } = state;
  switch (fix.do) {
    case 'remove': {
      // There's always at least one line to write in.
      if (state.doc.resolve(pos).parent.childCount === 1) return null;
      tr.delete(pos, end);
      return tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(pos, tr.doc.content.size))));
    }
    case 'element':
      // Moving (pause) to the far left keeps its brackets.
      return (fix.type === 'action' ? switchDirection(state, problem.line!) : null) ?? setLine(state, problem.line!, fix.type);
    case 'add': {
      const place = fix.type === 'character' ? pos : end;
      tr.insert(place, newLine(fix.type));
      return tr.setSelection(TextSelection.create(tr.doc, place + 1)).scrollIntoView();
    }
    case 'start':
      return tr.insertText(fix.text, pos + 1);
    case 'end':
      return tr.insertText(fix.text, pos + 1 + textOf(node).trimEnd().length, end - 1);
    default:
      return null;
  }
}

/** Makes one line another element, wherever the cursor is. */
export function setLine(state: EditorState, id: string, choice: ElementChoice): Transaction | null {
  const found = findNode(state.doc, id);
  if (!found) return null;
  const { tr } = state;
  changeElement(tr, found.pos, choice);
  return tr;
}

/**
 * Uses another name everywhere a character speaks or a place is a heading, and on your node boards.
 * What you've written about them goes along.
 */
export function rename(state: EditorState, what: 'character' | 'location', from: string, to: string): Transaction | null {
  const { tr } = state;
  if (from === to) return null;
  renamePages(tr, what, from, to);
  changeWords(tr, (line) => {
    const { type } = lineOf(line);
    const text = textOf(line);
    if (what === 'character' && type === 'character' && characterName(text) === from) return [{ ...nameIn(text), text: to }];
    if (what === 'location' && type === 'scene' && parseHeading(text).location === from) return [{ ...locationIn(text), text: to }];
    return [];
  });
  if (what === 'character') {
    const { boards } = settingsOf(state.doc);
    const isThem = ({ kind, text }: { kind: string; text: string }) => kind === 'character' && characterName(text) === from;
    if (boards.some(({ nodes }) => nodes.some(isThem))) {
      const change = <T extends { kind: string; text: string }>(node: T) => (isThem(node) ? { ...node, text: to } : node);
      tr.setDocAttribute('boards', boards.map((board) => ({ ...board, nodes: board.nodes.map(change) })));
    }
    const { items } = settingsOf(state.doc);
    const isCast = ({ category, name }: Item) => category === castCategory && characterName(name) === from;
    if (items.some(isCast)) tr.setDocAttribute('items', items.map((item) => (isCast(item) ? { ...item, name: to } : item)));
  }
  return tr.docChanged ? tr : null;
}

/** Puts a spelling right everywhere, keeping any capitals. */
function correctEverywhere(state: EditorState, wrong: string, right: string): Transaction | null {
  const { tr } = state;
  for (const { from, to, word } of mistakesIn(state)) {
    if (word.toLowerCase() !== wrong.toLowerCase()) continue;
    const isShouted = word.length > 1 && word === word.toUpperCase();
    const isCapital = word[0] !== word[0]!.toLowerCase();
    const text = isShouted ? right.toUpperCase() : isCapital ? right[0]!.toUpperCase() + right.slice(1) : right;
    tr.insertText(text, tr.mapping.map(from), tr.mapping.map(to));
  }
  return tr.docChanged ? tr : null;
}

/** The name above a speech that a line is in, or comes straight after. */
function cueAbove(doc: Node, index: number): Node | null {
  for (let at = index - 1; at >= 0; at--) {
    const line = doc.child(at);
    if (line.type.name !== 'line') return null;
    if (lineOf(line).type === 'character') return line;
    if (!isSpeech(lineOf(line).type)) return null;
  }
  return null;
}

/** Which way a few words in brackets, such as (pause), could move: into the speech, or out to the far left. */
export function directionMove(doc: Node, id: string): 'in' | 'out' | null {
  const found = findNode(doc, id);
  if (!found || doc.resolve(found.pos).depth > 0 || !isDirection(textOf(found.node))) return null;
  const { type } = lineOf(found.node);
  if (type === 'parenthetical') return textOf(found.node).trim() === '()' ? null : 'out';
  return type === 'action' && cueAbove(doc, doc.resolve(found.pos).index()) ? 'in' : null;
}

/**
 * Moves a direction between the speech and the far left. Its words and brackets stay the same. In the
 * middle of a speech, whoever's speaking is named again after it, and moving it back joins them up.
 */
export function switchDirection(state: EditorState, id: string): Transaction | null {
  const { doc, tr } = state;
  const move = directionMove(doc, id);
  if (!move) return null;
  const { node, pos } = findNode(doc, id)!;
  const index = doc.resolve(pos).index();
  const end = pos + node.nodeSize;
  const cue = cueAbove(doc, index);
  const next = doc.maybeChild(index + 1);
  const nextType = next?.type.name === 'line' ? lineOf(next).type : undefined;
  if (move === 'out') {
    if (cue && isSpeech(nextType)) tr.insert(end, newLine('character', textOf(cue), { vo: lineOf(cue).vo }));
  } else if (cue && next && nextType === 'character' && cueText(next) === cueText(cue)) {
    tr.delete(end, end + next.nodeSize);
  }
  return tr.setNodeAttribute(pos, 'type', move === 'out' ? 'action' : 'parenthetical');
}

/** Lines that are never a shot by mistake: somebody talking, or the start of a scene. */
export const canBeShot = (line: Node): boolean => {
  const { type } = lineOf(line);
  return !isSpeech(type) && type !== 'character' && type !== 'scene' && textOf(line).trim() !== '';
};

/** Makes a line a shot, and fills in some of its details in the shot list. */
export function markShot(state: EditorState, id: string, details: Partial<ShotCells>): Transaction | null {
  const found = findNode(state.doc, id);
  if (!found || !canBeShot(found.node)) return null;
  const { tr } = state;
  if (lineOf(found.node).type !== 'shot') changeElement(tr, found.pos, 'shot');
  const scenes = listScenes(tr.doc);
  const before = settingsOf(tr.doc).shotList;
  const listed = before.removed.includes(id) ? { ...before, removed: before.removed.filter((one) => one !== id) } : before;
  const list = changeCells(listed, gatherShots(tr.doc, scenes, listed), id, details);
  return list === before ? tr : tr.setDocAttribute('shotList', list);
}

/** Sorts one line, and any that go with it, the way Cleanup would. */
export function sortLine(state: EditorState, id: string, type: CleanType): Transaction | null {
  const reading = readAround(state.doc, id);
  if (!reading) return null;
  const { notes, results } = reading;
  const keys = new Set(results.filter(({ row }) => row.lineId === id).flatMap(({ group }) => group));
  const answers = Object.fromEntries([...keys].map((key) => [key, { type, isUsed: true }]));
  const wanted = shape(notes, answers).filter(({ row }) => keys.has(row.key));
  return applyCleanup(state, notes, wanted, {}, false);
}

/** Says a line is right as it is, so it isn't asked about again. */
export function settleLine(state: EditorState, id: string): Transaction | null {
  const found = findNode(state.doc, id);
  return found && state.tr.setNodeAttribute(found.pos, 'original', { id, text: textOf(found.node) });
}
