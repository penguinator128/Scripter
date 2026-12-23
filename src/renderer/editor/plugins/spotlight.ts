import { type EditorState, Plugin, PluginKey, type Transaction } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';

const key = new PluginKey<string | null>('spotlight');

/** Lights up one line while the app is asking you about it. */
export function spotlight(): Plugin<string | null> {
  return new Plugin<string | null>({
    key,
    state: {
      init: () => null,
      apply: (tr, value) => {
        const id = tr.getMeta(key) as string | null | undefined;
        return id === undefined ? value : id;
      },
    },
    props: {
      decorations(state) {
        const id = key.getState(state);
        if (!id) return null;
        const lit: Decoration[] = [];
        state.doc.forEach((node, pos) => {
          if (node.attrs.id === id) lit.push(Decoration.node(pos, pos + node.nodeSize, { class: 'spotlight' }));
        });
        return DecorationSet.create(state.doc, lit);
      },
    },
  });
}

export const setSpotlight = (state: EditorState, id: string | null): Transaction => state.tr.setMeta(key, id);
