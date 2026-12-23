import type { Node } from 'prosemirror-model';
import { EditorState } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import type { Layout } from '../../shared/script/layout';
import { plainText } from './plain-text';
import { layoutOf, pages } from './plugins/pages';

/** A script to read, drawn just like the page you write on. You can copy from it, but never change it. */
export class ScriptReader {
  readonly view: EditorView;

  constructor(doc: Node, label: string) {
    this.view = new EditorView(null, {
      state: EditorState.create({ doc, plugins: pages() }),
      editable: () => false,
      attributes: { 'aria-label': label, role: 'document', tabindex: '0' },
      clipboardTextSerializer: (slice) => plainText(slice.content),
    });
  }

  get layout(): Layout {
    return layoutOf(this.view.state);
  }

  /** Follows a script that's still being written. */
  show(doc: Node): void {
    if (doc !== this.view.state.doc) this.view.updateState(EditorState.create({ doc, plugins: this.view.state.plugins }));
  }

  close(): void {
    this.view.destroy();
  }
}
