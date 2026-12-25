import type { Node } from 'prosemirror-model';
import type { Box } from '../board/routes';
import { endsOf, pointedRow, routeArrows, type Target } from '../script/arrow-routes';
import { arrowLine, arrowShapes, boxPath, roundLine } from '../script/arrow-shapes';
import { characterWidth, type Layout, margins, rowHeight } from '../script/layout';
import { eachLine, findNode, listScenes } from '../script/scenes';
import { settingsOf } from '../script/schema';
import { type ListedSticky, listStickies, pointsAt, type StickyColour } from '../script/stickies';
import { stickyInk, stickyPalette } from '../script/sticky-colours';
import type { PlacedTone } from '../script/tones';
import { drawCards } from './blocks';
import { margin, Printer, type PrintTools, wrapText } from './printer';
import { blankSheet, drawInside, type PlacedBox, type PlacedPath, plainSpan, type Sheet, type Size } from './sheet';

// The script with your notes beside it. The page gets a little smaller to make room, and each note is
// only as big as its words. Any that don't fit get a number, and are on a page of their own after that one.

/** How much smaller the script's page is. Its words are still over 9 points. */
const scale = 0.77;
/** From the left of the paper to the page, and from the notes to the right. */
const pageLeft = 12;
const edge = 14;
const size = 8;
const smallSize = 7;
const leading = 1.3;
const inset = 5;
const gap = 5;

interface Beside {
  id: string;
  colour: StickyColour;
  text: string;
  /** Anything else to say about it, such as that it's done. */
  under: string[];
  /** Where it'd like the middle of its first row to be, on the script's own page. */
  want: number;
  arrows: { id: string; target: Target }[];
}

/** A note that's been made to fit its words. */
interface Fitted extends Beside {
  rows: { text: string; size: number }[];
  width: number;
  height: number;
}

/** Highlighted words, as boxes to go behind them, on each page. */
export function highlightsOn(doc: Node, layout: Layout): Map<number, PlacedBox[]> {
  const pages = new Map<number, PlacedBox[]>();
  eachLine(doc, (line, pos) => {
    const found: { from: number; to: number; colour: StickyColour }[] = [];
    line.forEach((node, offset) => {
      const mark = node.marks.find(({ type }) => type.name === 'highlight');
      if (!mark) return;
      const [from, colour] = [pos + 1 + offset, mark.attrs.colour as StickyColour];
      const last = found.at(-1);
      if (last?.to === from && last.colour === colour) last.to += node.nodeSize;
      else found.push({ from, to: from + node.nodeSize, colour });
    });
    for (const { from, to, colour } of found) {
      for (const { page, y, left, right } of layout.wordsAt(from, to)) {
        const box = {
          x: margins.left + left * characterWidth, y: margins.top + y * rowHeight,
          width: (right - left) * characterWidth, height: rowHeight, fill: stickyPalette[colour].highlight[0],
        };
        pages.set(page, [...(pages.get(page) ?? []), box]);
      }
    }
  });
  return pages;
}

/**
 * Puts things as near as they can be to where they'd like to go, in the same order, with none of them
 * touching. They have to fit in the space there is.
 */
export function stack(boxes: { y: number; height: number }[], top: number, bottom: number, gap: number): number[] {
  // Any that would touch become one run, which goes wherever's best for all of them together.
  const runs: { count: number; wish: number; height: number }[] = [];
  for (const { y, height } of boxes) {
    let run = { count: 1, wish: y, height };
    for (let above = runs.at(-1); above && above.wish / above.count + above.height + gap > run.wish / run.count; above = runs.at(-1)) {
      runs.pop();
      const down = above.height + gap;
      run = { count: above.count + run.count, wish: above.wish + run.wish - run.count * down, height: down + run.height };
    }
    runs.push(run);
  }
  const spare = bottom - top - boxes.reduce((total, { height }) => total + height + gap, -gap);
  let [used, index] = [0, 0];
  return runs.flatMap(({ count, wish }) => {
    // Without the ones above it, this is how far down the space that's left over it would start.
    const start = top + Math.min(Math.max(0, wish / count - used - top), Math.max(0, spare));
    return Array.from({ length: count }, () => {
      const y = start + used;
      used += boxes[index++]!.height + gap;
      return y;
    });
  });
}

/** Works out which notes go on which page. Only some of the script might be printed. */
function notesByPage(script: Node, printed: Node, layout: Layout, tones: PlacedTone[], hasDone: boolean): Map<number, Beside[]> {
  const isWhole = script === printed;
  const list = (doc: Node) => listStickies(doc, listScenes(doc), settingsOf(script).stickies);
  const everywhere = new Map(list(script).map(({ sticky, arrows }) => [sticky.id, arrows]));
  const topOf = (y: number) => margins.top + y * rowHeight;

  const targetsOf = ({ arrow, place }: ListedSticky['arrows'][number]) => {
    const rows = place ? layout.wordsAt(place.from, place.to) : [];
    return [...new Set(rows.map(({ page }) => page))].map((page) => {
      const here = rows.filter((row) => row.page === page);
      const [first, last] = [Math.min(...here.map(({ y }) => y)), Math.max(...here.map(({ y }) => y))];
      const target: Target =
        arrow.kind === 'words'
          ? { kind: 'words', rows: here.map((row) => pointedRow(layout, row, topOf(row.y), tones)) }
          : { kind: 'lines', parts: [{ ...endsOf(layout, page, first, last, tones), top: topOf(first), bottom: topOf(last) + rowHeight }] };
      return { page, id: arrow.id, target, middle: (topOf(first) + topOf(last) + rowHeight) / 2 };
    });
  };

  const pages = new Map<number, Beside[]>();
  const add = (page: number, note: Beside) => pages.set(page, [...(pages.get(page) ?? []), note]);
  for (const { sticky, pos, arrows } of list(printed)) {
    const { id, colour, text, isDone, line, down } = sticky;
    if (isDone && !hasDone) continue;
    const targets = arrows.flatMap(targetsOf);
    const isHere = isWhole || findNode(printed, line) !== null;
    // Notes about the scenes that aren't printed stay behind.
    if (targets.length === 0 && !isHere) continue;
    const under = everywhere.get(id)!.flatMap((one) => {
      if (targets.some(({ id }) => id === one.arrow.id)) return [];
      return [one.place ? `About ${pointsAt(one)}` : pointsAt(one)];
    });
    const note = { id, colour, text: text.trim(), under: [...under, ...(isDone ? ['Done'] : [])] };
    // One that points at more than one page is on each of them.
    for (const page of new Set(targets.map((one) => one.page))) {
      const here = targets.filter((one) => one.page === page);
      const want = here.reduce((total, { middle }) => total + middle, 0) / here.length;
      add(page, { ...note, want, arrows: here.map(({ id, target }) => ({ id, target })) });
    }
    if (targets.length > 0) continue;
    // Without an arrow, it's beside its own line. If that isn't printed, it's beside whatever comes next.
    const row = layout.rowAt(pos + 1) ?? layout.wordsAt(pos, printed.content.size)[0] ?? { page: 1, y: 0 };
    const want = Math.min(layout.paper.height - margins.bottom, Math.max(margins.top, topOf(row.y) + down + rowHeight / 2));
    add(row.page, { ...note, want, arrows: [] });
  }
  return pages;
}

/** Makes room for notes beside each page of the script. Null when there aren't any. */
export function notesBeside(work: {
  /** All of it, and the part that's being printed. */
  script: Node;
  printed: Node;
  layout: Layout;
  tones: PlacedTone[];
  hasDone: boolean;
  tools: PrintTools;
}): ((page: number, sheet: Sheet) => Sheet[]) | null {
  const { script, printed, layout, tones, hasDone, tools } = work;
  const { paper, labels } = layout;
  const pages = notesByPage(script, printed, layout, tones, hasDone);
  if (pages.size === 0) return null;

  const top = (paper.height * (1 - scale)) / 2;
  // The notes start a little way over the page's empty edge, with room for arrows to go up and down before the words.
  const x = pageLeft + (paper.width - 8) * scale;
  const [width, height] = [paper.width - edge - x, paper.height - edge * 2];
  const heightOf = (rows: Fitted['rows']) => rows.reduce((total, { size }) => total + size * leading, 0) + inset * 1.4;
  /** Exactly as big as its words. */
  const fit = (note: Beside, words: string, under: string[]): Fitted => {
    const rowsOf = (text: string, size: number) => wrapText(text, width - inset * 2, size, tools.measure).map((row) => ({ text: row, size }));
    const rows = [...(words || under.length === 0 ? rowsOf(words, size) : []), ...under.flatMap((one) => rowsOf(one, smallSize))];
    return { ...note, rows, width: Math.max(8, ...rows.map(({ text, size }) => tools.measure(text) * size)) + inset * 2, height: heightOf(rows) };
  };
  /** Notes that are on a page of their own keep the same number wherever they are. */
  const numbers = new Map<string, number>();
  const together = (notes: Pick<Fitted, 'height'>[]) => notes.reduce((total, { height }) => total + height + gap, -gap);

  return (page, sheet) => {
    const whole = blankSheet();
    whole.from = sheet.from;
    drawInside(whole, sheet, { x: pageLeft, y: top }, scale, paper);
    whole.boxes.push({ x: pageLeft, y: top, width: paper.width * scale, height: paper.height * scale, stroke: '#c4c4c4', line: 0.5 });
    const notes = (pages.get(page) ?? []).sort((a, b) => a.want - b.want);
    if (notes.length === 0) return [whole];

    // When there are too many, the longest go on a page of their own, so that as many as possible stay here.
    let fitted = notes.map((note) => fit(note, note.text, note.under));
    const isMoved = new Set<string>();
    const number = ({ id }: Beside) => `Note ${numbers.get(id)} – next page`;
    for (const longest of fitted.toSorted((a, b) => b.height - a.height)) {
      if (together(fitted) <= height) break;
      isMoved.add(longest.id);
      fitted = fitted.map((note) => (note === longest ? fit(note, number(note), []) : note));
    }
    const moved = notes.filter(({ id }) => isMoved.has(id));
    for (const { id } of moved) if (!numbers.has(id)) numbers.set(id, numbers.size + 1);
    fitted = fitted.map((note) => (isMoved.has(note.id) ? fit(note, number(note), []) : note));
    // With dozens on one page, even those have to get smaller. Their words are all on the next one.
    const squeeze = Math.min(1, height / together(fitted));

    const wants = fitted.map((note) => {
      const firstRow = inset * 0.7 + (note.rows[0]!.size * leading) / 2;
      return { y: top + note.want * scale - firstRow * squeeze, height: note.height * squeeze };
    });
    const places = stack(wants, edge, paper.height - edge, gap * squeeze);
    const boxes = fitted.map(({ width, height }, index): Box => ({ x, y: places[index]!, width: width * squeeze, height: height * squeeze }));
    fitted.forEach(({ colour, rows }, index) => {
      const { paper: fill, line: stroke } = stickyPalette[colour];
      const box = boxes[index]!;
      whole.paths.push({ d: boxPath(box, 2 * squeeze), fill: fill[0], stroke: stroke[0], line: 0.5 });
      let y = box.y + inset * 0.7 * squeeze;
      for (const row of rows) {
        const size = row.size * squeeze;
        whole.texts.push({ x: x + inset * squeeze, y: y + size, spans: [plainSpan(row.text)], size, font: 'sans', colour: stickyInk[0] });
        y += size * leading;
      }
    });

    // Arrows are worked out on the script's own page, then made smaller with it.
    const placed = fitted.map(({ id, arrows }, index) => {
      const box = boxes[index]!;
      const onPage = { x: (box.x - pageLeft) / scale, y: (box.y - top) / scale, width: box.width / scale, height: box.height / scale };
      return { id, side: 'right' as const, ...onPage, arrows };
    });
    for (const arrow of routeArrows(placed, paper)) {
      const { round, bracket, line, head } = arrowShapes(arrow);
      const [colour] = stickyPalette[notes.find(({ id }) => id === arrow.note)!.colour].line;
      const add = (d: string, look: Partial<PlacedPath>) => void (d && whole.paths.push({ d, x: pageLeft, y: top, scale, ...look }));
      add(round, { fill: colour, opacity: 0.1 });
      add(round, { stroke: colour, line: roundLine });
      add(bracket + line, { stroke: colour, line: arrowLine });
      add(head, { fill: colour });
    }
    if (moved.length === 0) return [whole];
    return [whole, ...notesPage(moved, numbers, labels[page - 1]!, paper, tools).map((next) => ({ ...next, from: sheet.from }))];
  };
}

/** The words of notes that didn't fit beside a page, straight after it. */
function notesPage(notes: Beside[], numbers: Map<string, number>, label: string, paper: Size, tools: PrintTools): Sheet[] {
  const title = `Notes for page ${label}`;
  const printer = new Printer(title, paper, tools);
  printer.write(title, margin, printer.y, { size: 13, isBold: true });
  printer.y += 26;
  const cards = notes.map(({ id, colour, text, under }) => {
    const { paper, line } = stickyPalette[colour];
    return { number: String(numbers.get(id)), colour: { paper: paper[0], line: line[0] }, text, under };
  });
  drawCards(printer, { kind: 'cards', cards });
  return printer.sheets;
}
