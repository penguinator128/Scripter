import { Fragment, type Node, Slice } from 'prosemirror-model';
import { Plugin, PluginKey } from 'prosemirror-state';
import type { DecorationSet } from 'prosemirror-view';
import { itemFinder } from '../../../shared/film/items';
import { schema, settingsOf } from '../../../shared/script/schema';
import { tagsInLine } from '../../../shared/script/tags';
import { type FindHighlights, highlightAll, updateHighlights } from './line-decorations';

const key = new PluginKey<DecorationSet>('tags');

/** Colours the words you've tagged with their category's colour. */
export function tagColours(): Plugin<DecorationSet> {
  return new Plugin({
    key,
    state: {
      init: (_config, { doc }) => highlightAll(doc, coloursIn(doc)),
      apply(tr, drawn, { doc: before }, { doc }) {
        if (!tr.docChanged) return drawn;
        const [was, now] = [settingsOf(before), settingsOf(doc)];
        const isSameList = was.items === now.items && was.itemCategories === now.itemCategories;
        return isSameList ? updateHighlights(drawn, tr, coloursIn(doc)) : highlightAll(doc, coloursIn(doc));
      },
    },
    props: {
      decorations: (state) => key.getState(state),
      // Words from another film can be tagged with something this one hasn't got.
      transformPasted(slice, { state }) {
        const find = itemFinder(settingsOf(state.doc).items);
        return new Slice(withoutStrangers(slice.content, (id) => find(id) !== undefined), slice.openStart, slice.openEnd);
      },
    },
  });
}

function coloursIn(doc: Node): FindHighlights {
  const { items, itemCategories } = settingsOf(doc);
  const find = itemFinder(items);
  const colours = new Map(itemCategories.map(({ id, colour }) => [id, colour]));
  return (line) =>
    tagsInLine(line).flatMap(({ item, from, to }) => {
      const found = find(item);
      return found ? [{ from, to, class: 'tagged', style: `--tag: ${colours.get(found.category) ?? 'gray'}` }] : [];
    });
}

function withoutStrangers(content: Fragment, isKnown: (id: string) => boolean): Fragment {
  const nodes: Node[] = [];
  content.forEach((node) => {
    const marks = node.marks.filter(({ type, attrs }) => type !== schema.marks.item || isKnown(attrs.id));
    nodes.push(node.isText ? node.mark(marks) : node.copy(withoutStrangers(node.content, isKnown)).mark(marks));
  });
  return Fragment.from(nodes);
}
