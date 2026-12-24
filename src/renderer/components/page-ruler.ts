import type { Node } from 'prosemirror-model';
import type { Point } from '../../shared/film/people';
import { endsOf, type PointedRow, pointedRow, type Target } from '../../shared/script/arrow-routes';
import { characterWidth, margins, type PaperSize, rowHeight } from '../../shared/script/layout';
import { overlap, wordsIn } from '../../shared/script/stickies';
import { textOf } from '../../shared/script/schema';
import { columns } from '../../shared/script/wrap';
import { layoutOf, tonesOf } from '../editor/plugins/pages';
import type { ScriptEditor } from '../editor/script-editor';
import type { Pointed } from '../editor/sticky-commands';

// Finds where things in the script are on screen, in points from the top left of the page. That's what
// everything beside the page is measured in, so it's the same at any size.

/** Turns places on the screen into places on the page. */
export interface Ruler {
  left: number;
  top: number;
  /** How big a point is on screen. */
  pt: number;
}

export function rulerOn(page: Element, { width }: PaperSize): Ruler {
  const rect = page.getBoundingClientRect();
  return { left: rect.left, top: rect.top, pt: rect.width / width };
}
export const onPage = ({ left, top, pt }: Ruler, x: number, y: number): Point => ({ x: (x - left) / pt, y: (y - top) / pt });

const textLeft = margins.left;
const textRight = ({ columns }: PaperSize) => margins.left + columns * characterWidth;
const middle = rowHeight / 2;

/** The top of the row a letter's on. */
function rowTop({ view }: ScriptEditor, ruler: Ruler, pos: number, side: 1 | -1 = 1): number {
  const { top, bottom } = view.coordsAtPos(pos, side);
  return onPage(ruler, 0, (top + bottom) / 2).y - middle;
}

/** The rows some words are on, going only by the screen. Notes you aren't printing have no place in the layout. */
function rowsOnScreen({ view }: ScriptEditor, ruler: Ruler, from: number, to: number): { top: number; left: number; right: number }[] {
  const range = document.createRange();
  const [start, end] = [view.domAtPos(from, 1), view.domAtPos(to, -1)];
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset);
  const rows: { top: number; left: number; right: number }[] = [];
  for (const rect of range.getClientRects()) {
    if (rect.width === 0) continue;
    const { x: left, y } = onPage(ruler, rect.left, (rect.top + rect.bottom) / 2);
    const right = left + rect.width / ruler.pt;
    const row = rows.find(({ top }) => Math.abs(top + middle - y) < middle / 2);
    if (row) Object.assign(row, { left: Math.min(row.left, left), right: Math.max(row.right, right) });
    else rows.push({ top: y - middle, left, right });
  }
  return rows;
}

/** Where an arrow has to go to reach some of the script. Without gaps between pages, a bracket carries straight on. */
export function targetOn(editor: ScriptEditor, ruler: Ruler, { kind, from, to }: Pointed, hasGaps: boolean): Target | null {
  const [layout, tones] = [layoutOf(editor.state), tonesOf(editor.state)];
  const whole = { first: textLeft, last: textRight(layout.paper) };
  const rows = layout.wordsAt(from, to);
  if (kind === 'words') {
    const pointed = rows.map((row) => pointedRow(layout, row, rowTop(editor, ruler, row.from), tones, hasGaps));
    if (pointed.length > 0) return { kind, rows: pointed };
    const seen = rowsOnScreen(editor, ruler, from, to);
    return { kind, rows: seen.map((row, index): PointedRow => ({ ...whole, ...row, isClearAbove: index === 0, isClearBelow: index === seen.length - 1 })) };
  }

  const pages = [...new Set(rows.map(({ page }) => page))];
  const parts = pages.map((page) => {
    const here = rows.filter((row) => row.page === page);
    const [first, last] = [here[0]!, here.at(-1)!];
    return {
      ...endsOf(layout, page, Math.min(...here.map(({ y }) => y)), Math.max(...here.map(({ y }) => y)), tones),
      top: rowTop(editor, ruler, first.from),
      bottom: rowTop(editor, ruler, last.from) + rowHeight,
    };
  });
  if (parts.length === 0) parts.push({ ...whole, top: 0, bottom: 0 });
  // Either end can be a note that isn't printed.
  if (rows[0]?.from !== from) Object.assign(parts[0]!, { ...whole, top: rowTop(editor, ruler, from) });
  if (rows.at(-1)?.to !== to) Object.assign(parts.at(-1)!, { ...whole, bottom: rowTop(editor, ruler, to, -1) + rowHeight });
  if (hasGaps || parts.length === 1) return { kind, parts };
  const joined = {
    first: Math.min(...parts.map(({ first }) => first)), last: Math.max(...parts.map(({ last }) => last)),
    top: parts[0]!.top, bottom: parts.at(-1)!.bottom,
  };
  return { kind, parts: [joined] };
}

/** A row on the page, and what it says. */
interface RowNow {
  from: number;
  to: number;
  top: number;
  left: number;
  right: number;
  line: Node;
  /** Where its line starts in the script. */
  pos: number;
}

function rowsNow(editor: ScriptEditor, ruler: Ruler, line: Node, pos: number): RowNow[] {
  const [start, end] = [pos + 1, pos + line.nodeSize - 1];
  const rows = layoutOf(editor.state).wordsAt(start, end).map((row): RowNow => ({
    from: row.from, to: row.to, line, pos,
    top: rowTop(editor, ruler, row.from),
    left: textLeft + row.left * characterWidth, right: textLeft + row.right * characterWidth,
  }));
  if (rows.length > 0 || !textOf(line).trim()) return rows;
  return rowsOnScreen(editor, ruler, start, end).flatMap((row) => {
    const at = (x: number) => editor.view.posAtCoords({ left: ruler.left + x * ruler.pt, top: ruler.top + (row.top + middle) * ruler.pt })?.pos;
    const [from, to] = [at(row.left + 1), at(row.right - 1)];
    return from && to && from < to ? [{ ...row, from, to, line, pos }] : [];
  });
}

/** Close enough to a word to mean that one, in pixels. A little further out is the whole row. */
const nearWord = 5;
/** How far above or below a row still means that one. Any more, and it isn't pointing at anything. */
const nearRow = 14;

/** What you'd point at from somewhere on the page. With `isRow` it's always a whole row, however far out to the side you are. */
export function aimAt(editor: ScriptEditor, ruler: Ruler, { x, y }: Point, isRow = false): Pointed | null {
  const { view, doc } = editor;
  const { paper } = layoutOf(editor.state);
  if (!isRow && (x < 40 || x > paper.width - overlap)) return null;
  const inside = Math.max(textLeft + 2, Math.min(textRight(paper) - 2, x));
  const found = view.posAtCoords({ left: ruler.left + inside * ruler.pt, top: ruler.top + y * ruler.pt });
  if (!found) return null;

  // Whatever's just above and below counts too, because between two lines it could be either.
  const $pos = doc.resolve(found.pos);
  const isInLine = $pos.parent.type.name === 'line';
  const [start, end] = isInLine ? [$pos.before(), $pos.after()] : [found.pos, found.pos];
  const rows: RowNow[] = [];
  doc.nodesBetween(Math.max(0, start - 2), Math.min(doc.content.size, end + 2), (node, pos) => {
    if (node.type.name === 'line') rows.push(...rowsNow(editor, ruler, node, pos));
    return node.type.name !== 'line' && node.type.name !== 'omitted';
  });
  const beside = (one: { left: number; right: number }) => Math.max(one.left - x, x - one.right, 0);
  const away = ({ top }: RowNow) => Math.max(top - y, y - top - rowHeight, 0);
  // In two speeches side by side, it's the one you're over.
  const [row] = rows.sort((a, b) => away(a) - away(b) || beside(a) - beside(b));
  if (!row || (!isRow && away(row) > nearRow)) return null;

  const near = nearWord / ruler.pt;
  if (!isRow && away(row) <= near) {
    const text = textOf(row.line);
    const first = row.from - row.pos - 1;
    const word = wordsIn(row.line)
      .filter(({ from, to }) => to > first && from < row.to - row.pos - 1 && /[\p{L}\p{N}]/u.test(text.slice(from, to)))
      .map((one) => {
        const across = (offset: number) => row.left + columns(text.slice(first, Math.max(first, offset))) * characterWidth;
        return { ...one, left: across(one.from), right: Math.min(row.right, across(one.to)) };
      })
      .sort((a, b) => beside(a) - beside(b))[0];
    if (word && beside(word) <= near) return { kind: 'words', from: row.pos + 1 + word.from, to: row.pos + 1 + word.to };
  }
  return { kind: 'lines', from: row.from, to: row.to };
}
