import type { Node } from 'prosemirror-model';
import { EditorState, type Transaction } from 'prosemirror-state';

/** Makes some changes to a script one after another, the way the app does. */
export function changed(doc: Node, ...changes: ((state: EditorState) => Transaction | null)[]): Node {
  let state = EditorState.create({ doc });
  for (const change of changes) {
    const tr = change(state);
    if (tr) state = state.apply(tr);
  }
  return state.doc;
}
