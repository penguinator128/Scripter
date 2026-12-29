import { Fragment, type Mark, type Node, Slice } from 'prosemirror-model';

/** Leaves some marks behind when words are pasted, such as a link to something this film hasn't got. */
export function keepMarks(slice: Slice, keep: (mark: Mark, text: string) => boolean): Slice {
  const kept = (content: Fragment): Fragment =>
    Fragment.from(
      content.content.map((node: Node) => {
        const marks = node.marks.filter((mark) => keep(mark, node.text ?? '\n'));
        return (node.isText ? node : node.copy(kept(node.content))).mark(marks);
      }),
    );
  return new Slice(kept(slice.content), slice.openStart, slice.openEnd);
}
