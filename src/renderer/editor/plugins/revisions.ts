import type { Node } from 'prosemirror-model';
import { type EditorState, Plugin, PluginKey } from 'prosemirror-state';
import { lineOf, settingsOf } from '../../../shared/script/schema';
import { changedPart } from './line-decorations';

/** Set on a change that shouldn't be marked, such as going back to an older version. */
export const unmarked = new PluginKey('unmarked');

function linesIn(doc: Node, from: number, to: number): Map<string, { node: Node; pos: number }> {
  const lines = new Map<string, { node: Node; pos: number }>();
  doc.nodesBetween(from, to, (node, pos) => {
    if (node.type.name === 'line') lines.set(lineOf(node).id, { node, pos });
    return node.type.name !== 'line';
  });
  return lines;
}

/** While changes are being marked, puts the newest revision on every line you change. */
export function markRevisions(): Plugin {
  return new Plugin({
    appendTransaction(transactions, before, state: EditorState) {
      const { markChanges, revisions } = settingsOf(state.doc);
      const revision = revisions.at(-1);
      if (!markChanges || !revision) return null;
      const isEdit = transactions.some(
        (tr) => tr.docChanged && !tr.getMeta('history$') && !tr.getMeta(unmarked),
      );
      if (!isEdit || transactions.some((tr) => tr.getMeta('history$') || tr.getMeta(unmarked))) return null;

      const now = changedPart(before.doc, state.doc);
      const then = changedPart(state.doc, before.doc);
      // One more line than changed, so a deletion can be marked on the line after it.
      const newLines = linesIn(state.doc, Math.max(0, now.from), Math.min(state.doc.content.size, now.to + 2));
      const oldLines = linesIn(before.doc, then.from, then.to);
      const wanted: number[] = [];
      for (const [id, { node, pos }] of newLines) {
        if (pos >= now.to) continue;
        const old = oldLines.get(id)?.node;
        const isSame =
          old && old.attrs.type === node.attrs.type && old.attrs.vo === node.attrs.vo && old.content.eq(node.content);
        if (!isSame) wanted.push(pos);
      }
      const isLineGone = [...oldLines.keys()].some((id) => !newLines.has(id));
      if (isLineGone && wanted.length === 0) {
        const next = [...newLines.values()].find(({ pos }) => pos >= now.to) ?? [...newLines.values()].at(-1);
        if (next) wanted.push(next.pos);
      }

      const tr = state.tr;
      for (const pos of wanted) {
        const node = state.doc.nodeAt(pos);
        if (node?.type.name === 'line' && node.attrs.revision !== revision.id && node.content.size > 0) {
          tr.setNodeAttribute(pos, 'revision', revision.id);
        }
      }
      return tr.docChanged ? tr : null;
    },
  });
}
