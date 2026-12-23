import { Plugin } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';

/** Marks the line you're on. script-page.css lights it up, or fades the others, when you've asked for that. */
export const currentLineMark = (): Plugin =>
  new Plugin({
    props: {
      decorations({ doc, selection: { $head } }) {
        if ($head.depth === 0) return null;
        return DecorationSet.create(doc, [Decoration.node($head.before(), $head.after(), { class: 'current-line' })]);
      },
    },
  });
