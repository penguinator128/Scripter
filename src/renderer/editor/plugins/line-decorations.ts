import type { Node } from 'prosemirror-model';
import type { Transaction } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';

export interface Highlight {
  from: number;
  to: number;
  class: string;
}

/** Finds the parts of one line to highlight, counted from the start of the line. */
export type FindHighlights = (line: Node) => Highlight[];

function highlightsBetween(doc: Node, from: number, to: number, find: FindHighlights): Decoration[] {
  const decorations: Decoration[] = [];
  doc.nodesBetween(from, to, (node, pos) => {
    if (node.type.name !== 'line') return;
    for (const highlight of find(node)) {
      const start = pos + 1;
      decorations.push(
        Decoration.inline(start + highlight.from, start + highlight.to, { class: highlight.class }),
      );
    }
  });
  return decorations;
}

export function highlightAll(doc: Node, find: FindHighlights): DecorationSet {
  return DecorationSet.create(doc, highlightsBetween(doc, 0, doc.content.size, find));
}

/** Only looks again at the lines that changed, which keeps typing quick in a long script. */
export function updateHighlights(
  highlights: DecorationSet,
  tr: Transaction,
  find: FindHighlights,
): DecorationSet {
  if (!tr.docChanged) return highlights;
  const { from, to } = changedPart(tr.before, tr.doc);
  const moved = highlights.map(tr.mapping, tr.doc);
  return moved.remove(moved.find(from, to)).add(tr.doc, highlightsBetween(tr.doc, from, to, find));
}

/** The part of the new script that isn't the same as before, in whole lines. */
export function changedPart(before: Node, after: Node): { from: number; to: number } {
  const most = Math.min(before.childCount, after.childCount);
  let start = 0;
  let from = 0;
  while (start < most && before.child(start) === after.child(start)) {
    from += after.child(start).nodeSize;
    start++;
  }
  let end = 0;
  let to = after.content.size;
  while (
    end < most - start &&
    before.child(before.childCount - 1 - end) === after.child(after.childCount - 1 - end)
  ) {
    to -= after.child(after.childCount - 1 - end).nodeSize;
    end++;
  }
  return { from, to };
}
