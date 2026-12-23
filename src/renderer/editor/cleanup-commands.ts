import type { Node } from 'prosemirror-model';
import { type EditorState, TextSelection, type Transaction } from 'prosemirror-state';
import { type Notes, type Result, titleKey, toNode } from '../../shared/cleanup/cleanup';
import { lineFrom, plainRun } from '../../shared/convert/inline';
import { findNode, listScenes } from '../../shared/script/scenes';
import { lineOf, newLine, settingsOf, textOf } from '../../shared/script/schema';
import type { ShotColumn } from '../../shared/script/shot-list';
import { changeCell, gatherShots } from '../../shared/script/shots';

export type ShotAnswers = Record<string, Partial<Record<ShotColumn, string>>>;

/**
 * Puts the tidied lines into the script as one change, so one Undo brings everything back. Each
 * line remembers what it was before.
 */
export function applyCleanup(
  state: EditorState,
  notes: Notes,
  results: Result[],
  details: ShotAnswers,
  removeEmpty: boolean,
  /** Titles such as "Ms Jones" that you've said aren't shots, so they aren't asked about again. */
  titles: string[] = [],
): Transaction | null {
  const byLine = new Map<string, Result[]>();
  for (const result of results) {
    const { lineId } = result.row;
    byLine.set(lineId, [...(byLine.get(lineId) ?? []), result]);
  }
  const empty = new Set(removeEmpty ? notes.empty : []);
  const shotIds = new Map<string, string>();
  const nodes: Node[] = [];
  let hasChanged = false;

  state.doc.forEach((line) => {
    const id = line.attrs.id as string;
    if (empty.has(id)) {
      hasChanged = true;
      return;
    }
    const rows = byLine.get(id);
    if (!rows?.some(({ isUsed, isChange }) => isUsed && isChange)) {
      // Choosing Action for something it asked about means it needn't ask again.
      const isSettled = rows?.length === 1 && rows[0]!.isUsed && rows[0]!.finding.confidence === 'unsure';
      if (isSettled) hasChanged = true;
      nodes.push(isSettled ? withAttributes(line, { original: { id, text: textOf(line) } }) : line);
      return;
    }
    hasChanged = true;
    const original = { id, text: textOf(line) };
    let isIdFree = true;
    for (const { row, lines, isUsed } of rows) {
      const made = isUsed ? lines.map(toNode) : [lineFrom('action', row.runs)];
      made.forEach((node, index) => {
        // The line with the words in it keeps the ID, so anything linked to it still works.
        const isMain = index === made.length - 1 && isIdFree;
        if (isMain) isIdFree = false;
        const attributes = { original, ...(isMain && { id }) };
        nodes.push(withAttributes(node, attributes));
        if (lineOf(node).type === 'shot') shotIds.set(row.key, lineOf(nodes.at(-1)!).id);
      });
    }
  });
  const { ignored } = settingsOf(state.doc);
  const added = titles.map(titleKey).filter((key) => !ignored.includes(key));
  if (!hasChanged && added.length === 0) return null;
  if (nodes.length === 0) nodes.push(newLine('action'));

  const tr = state.tr;
  if (hasChanged) tr.replaceWith(0, state.doc.content.size, nodes);
  if (added.length > 0) tr.setDocAttribute('ignored', [...ignored, ...added]);
  const scenes = listScenes(tr.doc);
  let list = settingsOf(tr.doc).shotList;
  for (const [key, cells] of Object.entries(details)) {
    const id = shotIds.get(key);
    if (!id) continue;
    for (const [column, value] of Object.entries(cells)) {
      const text = value?.trim();
      if (text) list = changeCell(list, gatherShots(tr.doc, scenes, list), id, column as ShotColumn, text);
    }
  }
  if (list !== settingsOf(tr.doc).shotList) tr.setDocAttribute('shotList', list);
  // The cursor stays in the same words, even with new lines above them.
  const { $head } = state.selection;
  const line = findNode(tr.doc, $head.parent.attrs.id);
  if (line?.node.type.name === 'line') {
    return tr.setSelection(TextSelection.create(tr.doc, line.pos + 1 + Math.min($head.parentOffset, line.node.content.size)));
  }
  return tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min($head.pos, tr.doc.content.size))));
}

const withAttributes = (node: Node, attributes: object): Node =>
  node.type.create({ ...node.attrs, ...attributes }, node.content, node.marks);

/** Puts back what a tidied line said before, exactly. */
export function restoreOriginal(state: EditorState): Transaction | null {
  const { $head } = state.selection;
  if ($head.depth !== 1) return null;
  const { original } = lineOf($head.parent);
  if (!original) return null;
  const { doc } = state;
  const isSame = (index: number) => {
    const node = doc.maybeChild(index);
    return node?.type.name === 'line' && lineOf(node).original?.id === original.id;
  };
  let first = $head.index(0);
  let last = first;
  while (first > 0 && isSame(first - 1)) first--;
  while (isSame(last + 1)) last++;
  let from = 0;
  for (let index = 0; index < first; index++) from += doc.child(index).nodeSize;
  let to = from;
  for (let index = first; index <= last; index++) to += doc.child(index).nodeSize;
  const line = lineFrom('action', [plainRun(original.text)], { id: original.id });
  const tr = state.tr.replaceWith(from, to, line);
  return tr.setSelection(TextSelection.near(tr.doc.resolve(from + 1)));
}

/** Fills in who's speaking on a line that didn't say. */
export function nameSpeaker(state: EditorState, id: string, name: string): Transaction | null {
  const found = findNode(state.doc, id);
  if (!name.trim() || !found) return null;
  return state.tr.insertText(name.trim(), found.pos + 1, found.pos + 1 + found.node.content.size);
}
