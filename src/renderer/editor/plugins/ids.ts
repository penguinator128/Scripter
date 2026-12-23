import { Fragment, type Node, Slice } from 'prosemirror-model';
import { Plugin } from 'prosemirror-state';
import { newId } from '../../../shared/script/schema';

const hasId = (node: Node) => node.type.name === 'line' || node.type.name === 'omitted';

/**
 * Gives every line an ID of its own that never changes. Copied lines get a new one. Lines that are
 * cut and pasted keep theirs, so anything linked to them still works.
 */
export function permanentIds(): Plugin {
  return new Plugin({
    appendTransaction(transactions, _before, state) {
      if (!transactions.some((tr) => tr.docChanged)) return null;
      const seen = new Set<string>();
      const tr = state.tr;
      state.doc.descendants((node, pos) => {
        if (!hasId(node)) return node.type.name.startsWith('dual');
        if (!node.attrs.id || seen.has(node.attrs.id)) tr.setNodeAttribute(pos, 'id', newId());
        else seen.add(node.attrs.id);
        return false;
      });
      return tr.docChanged ? tr : null;
    },
    props: {
      transformPasted(slice, view) {
        if (view.dragging?.move) return slice;
        const inUse = new Set<string>();
        view.state.doc.descendants((node) => void (hasId(node) && inUse.add(node.attrs.id)));
        const renew = (content: Fragment): Fragment => {
          const nodes: Node[] = [];
          content.forEach((node) => {
            const isCopy = hasId(node) && inUse.has(node.attrs.id);
            const attrs = isCopy ? { ...node.attrs, id: newId() } : node.attrs;
            nodes.push(node.isText ? node : node.type.create(attrs, renew(node.content), node.marks));
          });
          return Fragment.from(nodes);
        };
        return new Slice(renew(slice.content), slice.openStart, slice.openEnd);
      },
    },
  });
}
