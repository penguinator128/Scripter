import { Fragment, type Node, Slice } from 'prosemirror-model';
import { Plugin, PluginKey } from 'prosemirror-state';
import type { DecorationSet } from 'prosemirror-view';
import { listScenes } from '../../../shared/script/scenes';
import { schema, settingsOf } from '../../../shared/script/schema';
import { linkedWords, linksInLine } from '../../../shared/script/shot-links';
import { coverNewLines, gatherShots, keepColours, shotsIn } from '../../../shared/script/shots';
import { type FindHighlights, type Highlight, highlightAll, updateHighlights } from './line-decorations';

interface Drawn {
  decorations: DecorationSet;
  /** Each shot's colour, to tell when they've changed. */
  colours: Map<string, string>;
}
const key = new PluginKey<Drawn>('shotLinks');

/** Underlines words linked to a shot in that shot's colour. */
export function shotLinks(): Plugin<Drawn> {
  return new Plugin({
    key,
    state: {
      init: (_config, { doc }) => draw(doc),
      apply(tr, drawn, _before, { doc }) {
        if (!tr.docChanged) return drawn;
        const colours = coloursIn(doc);
        const isSame = colours.size === drawn.colours.size && [...colours].every(([id, colour]) => drawn.colours.get(id) === colour);
        return isSame ? { colours, decorations: updateHighlights(drawn.decorations, tr, underlines(colours)) } : draw(doc);
      },
    },
    // A new line in the middle of what a shot covers is part of it too, and a new shot leaves the
    // others the colour they were. Both are part of the same step to undo.
    appendTransaction(transactions, { doc: before }, { doc, tr }) {
      if (!transactions.some(({ docChanged }) => docChanged) || transactions.some((one) => one.getMeta('history$'))) return null;
      const covered = coverNewLines(before, doc);
      const list = covered ?? settingsOf(doc).shotList;
      const shots = covered ? gatherShots(doc, listScenes(doc), covered) : shotsIn(doc);
      const next = keepColours(shotsIn(before), shots, list) ?? covered;
      return next && tr.setDocAttribute('shotList', next);
    },
    props: {
      decorations: (state) => key.getState(state)?.decorations,
      // Cutting and pasting keeps the links. A copy starts without any, because it's said another time.
      transformPasted(slice, { state, dragging }, isPlain) {
        if (dragging?.move || isPlain) return slice;
        const shots = new Set(shotsIn(state.doc).map(({ id }) => id));
        const words = linkedWords(state.doc);
        const isMoving = (id: string, text: string) => shots.has(id) && !words.get(id)?.some((one) => one.text.includes(text));
        return new Slice(withoutCopies(slice.content, isMoving), slice.openStart, slice.openEnd);
      },
    },
  });
}

const draw = (doc: Node): Drawn => {
  const colours = coloursIn(doc);
  return { colours, decorations: highlightAll(doc, underlines(colours)) };
};

/** The colours of the shots that have words. Most scripts haven't got any, so most typing skips the rest. */
function coloursIn(doc: Node): Map<string, string> {
  const words = linkedWords(doc);
  if (words.size === 0) return new Map();
  return new Map(shotsIn(doc).flatMap(({ id, colour }) => (words.has(id) ? [[id, colour] as const] : [])));
}

/** One underline for each shot. Where several have the same words, they sit on top of each other. */
const underlines = (colours: Map<string, string>): FindHighlights => (line) => {
  const order = [...colours.keys()];
  const links = linksInLine(line)
    .filter(({ shot }) => colours.has(shot))
    .sort((a, b) => order.indexOf(a.shot) - order.indexOf(b.shot));
  const ends = [...new Set(links.flatMap(({ from, to }) => [from, to]))].sort((a, b) => a - b);
  return ends.slice(1).flatMap((to, index): Highlight[] => {
    const from = ends[index]!;
    const here = links.filter((link) => link.from <= from && link.to >= to);
    if (here.length === 0) return [];
    const stripes = here.map(({ shot }, row) => `${colours.get(shot)} ${row * 2}px ${row * 2 + 2}px`);
    return [{ from, to, class: 'linked', style: `--linked: linear-gradient(to top, ${stripes.join(', ')}); --links: ${here.length}` }];
  });
};

function withoutCopies(content: Fragment, isMoving: (id: string, text: string) => boolean): Fragment {
  const nodes: Node[] = [];
  content.forEach((node) => {
    if (!node.isText) return void nodes.push(node.copy(withoutCopies(node.content, isMoving)).mark(node.marks));
    nodes.push(node.mark(node.marks.filter(({ type, attrs }) => type !== schema.marks.shot || isMoving(attrs.id, node.text!))));
  });
  return Fragment.from(nodes);
}
