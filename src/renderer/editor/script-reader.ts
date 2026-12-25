import type { Node } from 'prosemirror-model';
import { EditorState } from 'prosemirror-state';
import { Decoration, DecorationSet, EditorView } from 'prosemirror-view';
import type { Layout } from '../../shared/script/layout';
import { plainText } from './plain-text';
import { layoutOf, pages } from './plugins/pages';

/** A line to point out, and which of its words. */
export interface LineMark {
  /** Where the line starts in the script. */
  pos: number;
  className: string;
  /** Counted from the start of the line. */
  words: { from: number; to: number }[];
}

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

  /** Points out some lines, and nothing else. */
  mark(marks: LineMark[]): void {
    const { doc } = this.view.state;
    const found = marks.flatMap(({ pos, className, words }) => {
      const line = doc.nodeAt(pos);
      if (!line) return [];
      const size = line.content.size;
      return [
        Decoration.node(pos, pos + line.nodeSize, { class: className }),
        ...words
          .filter(({ from, to }) => from < Math.min(to, size))
          .map(({ from, to }) => Decoration.inline(pos + 1 + from, pos + 1 + Math.min(to, size), { class: 'differs-words' })),
      ];
    });
    const drawn = DecorationSet.create(doc, found);
    this.view.setProps({ decorations: () => drawn });
  }

  close(): void {
    this.view.destroy();
  }
}
