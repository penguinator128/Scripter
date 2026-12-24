import type { Node } from 'prosemirror-model';
import { type EditorState, Plugin, PluginKey, TextSelection } from 'prosemirror-state';
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view';
import { unnamedSpeakers } from '../../../shared/checks/missing';
import { elementChoices, choiceFor } from '../../../shared/script/elements';
import { characterWidth, continuedCue, type Layout, layOut, margins, more, type PageBreak, rowHeight } from '../../../shared/script/layout';
import { eachLine } from '../../../shared/script/scenes';
import { lineOf, type RevisionColour, settingsOf, textOf } from '../../../shared/script/schema';
import { type PlacedTone, placeTones, tickSize, toneRise } from '../../../shared/script/tones';
import { keepTogether } from '../../../shared/script/wrap';
import { highlightAll, type Highlight, updateHighlights } from './line-decorations';

const key = new PluginKey<PagesState>('pages');

interface PagesState {
  layout: Layout;
  tones: PlacedTone[];
  decorations: DecorationSet;
}

export function layoutOf(state: EditorState): Layout {
  return key.getState(state)!.layout;
}

/** Where every tone note is printed. */
export const tonesOf = (state: EditorState): PlacedTone[] => key.getState(state)!.tones;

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
        handleKeyDown: (view, event) => event.key === 'ArrowUp' && moveUpOverBreak(view, event),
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
  ];
}

/** Names the element on the empty line you're on, so you know what you're about to type. */
export const emptyLineHints = () => new Plugin({ props: { decorations: emptyLineHint } });

/**
 * From the very first character of a page, the browser's own Up key skips a row when the break is
 * in the middle of a line. This goes to the last row of the page before instead.
 */
function moveUpOverBreak(view: EditorView, { shiftKey, altKey, ctrlKey, metaKey }: KeyboardEvent): boolean {
  if (altKey || ctrlKey || metaKey) return false;
  const { doc, selection, tr } = view.state;
  const { head, $head } = selection;
  if (!layoutOf(view.state).breaks.some(({ pos, inside }) => inside && pos === head)) return false;
  const line = view.nodeDOM($head.before()) as HTMLElement;
  const { top, bottom } = view.coordsAtPos(head - 1);
  const above = view.posAtCoords({ left: line.getBoundingClientRect().left + 1, top: (top + bottom) / 2 });
  if (!above || above.pos >= head) return false;
  const anchor = shiftKey ? selection.anchor : above.pos;
  view.dispatch(tr.setSelection(TextSelection.create(doc, anchor, above.pos)).scrollIntoView());
  return true;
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
  const revisions = new Map(settingsOf(doc).revisions.map(({ id, colour }) => [id, colour]));
  if (revisions.size > 0) {
    eachLine(doc, (line, pos) => {
      const colour = revisions.get(lineOf(line).revision ?? '');
      if (colour) decorations.push(drawMark(pos + 1, colour));
    });
  }
  const tones = placeTones(doc, layout);
  for (const tone of tones) decorations.push(drawTone(tone, layout));
  const unnamed = new Set(unnamedSpeakers(doc).map(({ id }) => id));
  if (unnamed.size > 0) {
    eachLine(doc, (line, pos) => {
      if (!unnamed.has(lineOf(line).id)) return;
      decorations.push(Decoration.node(pos, pos + line.nodeSize, { 'data-unassigned': '' }));
    });
  }
  for (const pos of layout.stacked) {
    const size = doc.nodeAt(pos)!.nodeSize;
    decorations.push(Decoration.node(pos, pos + size, { class: 'dual-stacked' }));
  }
  return { layout, tones, decorations: DecorationSet.create(doc, decorations) };
}

/** The star in the margin beside a line that's changed. */
function drawMark(pos: number, colour: RevisionColour): Decoration {
  return Decoration.widget(
    pos,
    () => {
      const mark = document.createElement('span');
      mark.className = 'revision-mark';
      mark.dataset.colour = colour;
      mark.title = 'Changed in a revision';
      return mark;
    },
    { side: -2, marks: [], ignoreSelection: true, key: `revision|${colour}` },
  );
}

/**
 * A tone note, exactly where the PDF has it. It's measured from the top of the line it's about, so any
 * page breaks between the two are added on.
 */
function drawTone({ id, side, at, rows, tick }: PlacedTone, { breaks }: Layout): Decoration {
  const above = breaks.filter(({ pos, inside }) => inside && pos > at.pos && pos <= at.pos + 1 + at.from);
  const skipped = above.reduce((total, one) => total + one.emptyRows + Number(one.hasMore) + Number(one.speaker !== null), 0);
  const left = margins.left + at.column * characterWidth;
  const top = margins.top + (at.y - at.row) * rowHeight;
  const place = ({ style }: HTMLElement, x: number, y: number) => {
    style.setProperty('--x', (x - left).toFixed(2));
    style.setProperty('--y', (y - top).toFixed(2));
  };
  return Decoration.widget(
    at.pos + 1,
    () => {
      const note = document.createElement('span');
      note.className = 'tone-note';
      note.dataset.note = id;
      note.dataset.side = side;
      note.style.setProperty('--breaks', String(above.length));
      note.style.setProperty('--skipped', String(skipped));
      for (const { text, x, y } of rows) {
        const row = document.createElement('span');
        row.textContent = text;
        place(row, x, y - toneRise);
        note.append(row);
      }
      if (tick) {
        const mark = document.createElement('i');
        mark.style.setProperty('--wide', String(tickSize.width));
        mark.style.setProperty('--tall', String(tickSize.height));
        place(mark, tick.x, tick.y);
        note.append(mark);
      }
      return note;
    },
    {
      side: -2,
      marks: [],
      ignoreSelection: true,
      key: JSON.stringify([id, side, left, top, above.length, skipped, rows, tick]),
    },
  );
}

function drawBreak(pageBreak: PageBreak, { paper }: Layout): Decoration {
  const { pos, inside, emptyRows, speaker, hasMore, label } = pageBreak;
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
      element.append(part('page-break-bottom'), part('page-break-gap'), part('page-break-top', `${label}.`));
      if (cue) element.append(part('page-break-cue', cue));
      return element;
    },
    {
      side: -1,
      marks: [],
      ignoreSelection: true,
      key: [inside, emptyRows, cue, hasMore, label].join('|'),
    },
  );
}

function emptyLineHint({ selection, doc }: EditorState): DecorationSet | null {
  const { $head } = selection;
  if ($head.parent.type.name !== 'line' || $head.parent.content.size > 0) return null;
  const { type, vo } = lineOf($head.parent);
  const choice = choiceFor(type, vo);
  const name = elementChoices.find((element) => element.choice === choice)!.name;
  const pos = $head.before();
  return DecorationSet.create(doc, [Decoration.node(pos, pos + 2, { 'data-hint': name })]);
}
