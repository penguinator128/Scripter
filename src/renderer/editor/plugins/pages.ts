import type { Node } from 'prosemirror-model';
import { type EditorState, Plugin, PluginKey } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { elementChoices, choiceFor } from '../../../shared/script/elements';
import { continuedCue, type Layout, layOut, more, type PageBreak } from '../../../shared/script/layout';
import { lineOf, settingsOf, textOf } from '../../../shared/script/schema';
import { keepTogether } from '../../../shared/script/wrap';
import { highlightAll, type Highlight, updateHighlights } from './line-decorations';

const key = new PluginKey<PagesState>('pages');

interface PagesState {
  layout: Layout;
  decorations: DecorationSet;
}

export function layoutOf(state: EditorState): Layout {
  return key.getState(state)!.layout;
}

/** Draws the page breaks the layout engine chose. The editor never works out its own. */
export function pages(): Plugin[] {
  return [
    new Plugin<PagesState>({
      key,
      state: {
        init: (_config, { doc }) => drawPages(doc),
        apply: (tr, value) => (tr.docChanged ? drawPages(tr.doc) : value),
      },
      props: {
        decorations(state) {
          return this.getState(state)!.decorations;
        },
      },
    }),
    new Plugin<DecorationSet>({
      state: {
        init: (_config, { doc }) => highlightAll(doc, findDashes),
        apply: (tr, dashes) => updateHighlights(dashes, tr, findDashes),
      },
      props: {
        decorations(state) {
          return this.getState(state);
        },
      },
    }),
    new Plugin({ props: { decorations: emptyLineHint } }),
  ];
}

/** Stops the browser splitting a dash from its word, the same way the layout engine does. */
function findDashes(line: Node): Highlight[] {
  const text = textOf(line);
  if (!text.includes('-') && !text.includes('—')) return [];
  return Array.from(text.matchAll(keepTogether), ({ index, 0: match }) => ({
    from: index,
    to: index + match.length,
    class: 'keep-together',
  })).filter(({ from, to }) => to - from > 1);
}

function drawPages(doc: Node): PagesState {
  const layout = layOut(doc);
  const decorations = layout.breaks.map((pageBreak) => drawBreak(pageBreak, layout));
  const { sceneNumbers } = settingsOf(doc);

  doc.forEach((node, pos) => {
    const number = layout.numbers.get(node.attrs.id);
    if (number && sceneNumbers) {
      decorations.push(Decoration.node(pos, pos + node.nodeSize, { 'data-number': number }));
    }
  });
  for (const pos of layout.stacked) {
    const size = doc.nodeAt(pos)!.nodeSize;
    decorations.push(Decoration.node(pos, pos + size, { class: 'dual-stacked' }));
  }
  return { layout, decorations: DecorationSet.create(doc, decorations) };
}

function drawBreak(pageBreak: PageBreak, { paper }: Layout): Decoration {
  const { pos, inside, emptyRows, speaker, hasMore, page } = pageBreak;
  const cue = speaker && continuedCue(speaker, paper);
  return Decoration.widget(
    pos,
    () => {
      const part = (name: string, text = '') => {
        const element = document.createElement('div');
        element.className = name;
        element.textContent = text;
        return element;
      };
      const element = part('page-break');
      element.style.setProperty('--empty-rows', String(emptyRows));
      element.setAttribute('aria-hidden', 'true');
      if (hasMore) element.append(part('page-break-cue', more));
      element.append(part('page-break-bottom'), part('page-break-gap'), part('page-break-top', `${page}.`));
      if (cue) element.append(part('page-break-cue', cue));
      return element;
    },
    {
      side: -1,
      marks: [],
      ignoreSelection: true,
      key: [inside, emptyRows, cue, hasMore, page].join('|'),
    },
  );
}

/** Names the element on an empty line, so you know what you're about to type. */
function emptyLineHint({ selection, doc }: EditorState): DecorationSet | null {
  const { $head } = selection;
  if ($head.parent.type.name !== 'line' || $head.parent.content.size > 0) return null;
  const { type, vo } = lineOf($head.parent);
  const choice = choiceFor(type, vo);
  const name = elementChoices.find((element) => element.choice === choice)!.name;
  const pos = $head.before();
  return DecorationSet.create(doc, [Decoration.node(pos, pos + 2, { 'data-hint': name })]);
}
