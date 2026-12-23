import { type EditorState, Plugin, PluginKey, type Transaction } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';

const key = new PluginKey<string[]>('spotlight');

/** Lights up the lines the app is asking you about. */
export function spotlight(): Plugin<string[]> {
  return new Plugin<string[]>({
    key,
    state: {
      init: () => [],
      apply: (tr, value) => (tr.getMeta(key) as string[] | undefined) ?? value,
    },
    props: {
      decorations(state) {
        const ids = key.getState(state)!;
        if (ids.length === 0) return null;
        const lit: Decoration[] = [];
        state.doc.forEach((node, pos) => {
          if (ids.includes(node.attrs.id)) lit.push(Decoration.node(pos, pos + node.nodeSize, { class: 'spotlight' }));
        });
        return DecorationSet.create(state.doc, lit);
      },
    },
  });
}

export const setSpotlight = (state: EditorState, ids: string[]): Transaction => state.tr.setMeta(key, ids);
