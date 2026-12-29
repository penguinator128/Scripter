import type { Node } from 'prosemirror-model';
import {
  capitals,
  dualLayouts,
  elementLayouts,
  type ElementType,
  isSpeech,
  voiceoverMark,
} from './elements';
import { cueText } from './scenes';
import { lineOf, type LockedPage, type Paper, type ScriptSettings, settingsOf, textOf } from './schema';
import { columns, wrap } from './wrap';

/**
 * The one place that decides what goes on each page. The editor, the export preview and the PDF
 * all use it, so their page breaks always match.
 *
 * Everything is measured in rows and characters: 12 point Courier Prime fits 6 rows to an inch
 * and 10 characters to an inch.
 */

export interface PaperSize {
  /** In points, 72 to an inch. */
  width: number;
  height: number;
  /** How many characters fit between the margins. */
  columns: number;
  rows: number;
}

export const papers: Record<Paper, PaperSize> = {
  a4: { width: 595.28, height: 841.89, columns: 57, rows: 58 },
  letter: { width: 612, height: 792, columns: 60, rows: 54 },
};

/** In points. 1.5 inches on the left and 1 inch everywhere else. */
export const margins = { left: 108, right: 72, top: 72, bottom: 72 };
export const rowHeight = 12;
/** How wide every Courier Prime character is at 12 point. */
export const characterWidth = (12 * 1228) / 2048;
/** From the top of a row down to the line the letters sit on. */
export const baseline = 8.64;
export const more = '(MORE)';
export const continued = " (CONT'D)";

const dualGap = 3;
export const dualColumns = (paper: PaperSize) => Math.floor((paper.columns - dualGap) / 2);

export interface Span {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

/** One printed row. */
export interface Row {
  y: number;
  column: number;
  spans: Span[];
  sceneNumber?: string;
  /** How many rows tall the box around this is, when it has one. The box starts at y. */
  box?: number;
  /** The revision the words on this row last changed in. */
  revision?: string;
}

/** Where a page ends in the script, and what the editor draws there. */
export interface PageBreak {
  pos: number;
  /** True when the break falls inside a line instead of between two. */
  inside: boolean;
  /** Blank rows left at the bottom of the page. */
  emptyRows: number;
  /** The cue repeated at the top of the next page, when a speech carries over. */
  speaker: string | null;
  /** Whether there was room for (MORE) under the speech. */
  hasMore: boolean;
  /** What's printed as the number of the page that starts here. */
  label: string;
}

/** Where some of what's said is printed. */
export interface RowPlace {
  page: number;
  y: number;
  /** The line it's in: where that is in the script, and its words. */
  pos: number;
  line: Node;
  /** Which of the line's rows it is, and the part of its words that's on it. */
  row: number;
  from: number;
  to: number;
  /** Where the row starts across the page, in characters, and the edges of the speech it's in. */
  column: number;
  left: number;
  right: number;
  /** Whether the speech carries on from the page before, or over to the next one, right here. */
  isAfterBreak: boolean;
  isBeforeBreak: boolean;
}

/** Some words on one printed row. */
export interface WordsOnRow {
  page: number;
  /** Which row of the page it is. */
  y: number;
  /** Where they start and end in the script. */
  from: number;
  to: number;
  /** Their edges, in characters from the left margin. */
  left: number;
  right: number;
}

export interface SceneLength {
  page: number;
  /** In eighths of a page. */
  eighths: number;
}

export interface Layout {
  paper: PaperSize;
  pageCount: number;
  /** Blank rows at the bottom of the last page. */
  emptyRowsAtEnd: number;
  breaks: PageBreak[];
  /** The number printed on each page. After pages are locked, extra ones are 3A, 3B and so on. */
  labels: string[];
  /** Where each page after the first starts, ready to be locked. */
  starts: LockedPage[];
  scenes: Map<string, SceneLength>;
  /** Scene numbers, by the ID of the scene. */
  numbers: Map<string, string>;
  /** Dual dialogue too tall for one page, so it's printed one speech after the other. */
  stacked: number[];
  pageAt(pos: number): number;
  rowsOn(page: number): Row[];
  /** Finds the row a letter is on, for letters in a speech. */
  rowAt(pos: number): RowPlace | null;
  /** Finds every row that part of the script is printed on. Blank ones aren't there. */
  wordsAt(from: number, to: number): WordsOnRow[];
}

interface Block {
  pos: number;
  node: Node;
  kind: 'line' | 'dual' | 'omitted';
  type: ElementType | null;
  /** Where each wrapped row starts in the text. */
  starts: number[];
  height: number;
  /** Empty rows inside the top and bottom of a box. */
  pad: number;
  space: number;
  /** Who's speaking, when this is part of a speech. */
  speaker: string | null;
  sceneNumber?: string;
}

/** A run of rows from one block that landed on one page. */
interface Piece {
  block: Block;
  from: number;
  to: number;
  y: number;
}

interface PageContents {
  pieces: Piece[];
  /** The cue repeated at the top. */
  speaker: string | null;
  /** The row (MORE) is on. */
  moreRow: number | null;
  startPos: number;
}

interface Place {
  index: number;
  row: number;
  /** Rows filled on the page before this point. */
  used: number;
}

const wraps = new WeakMap<Node, Map<number, number[]>>();

/** Lines that haven't changed keep their wrapping, which keeps typing quick in a long script. */
function wrapLine(node: Node, width: number): number[] {
  let byWidth = wraps.get(node);
  if (!byWidth) wraps.set(node, (byWidth = new Map()));
  let starts = byWidth.get(width);
  if (!starts) byWidth.set(width, (starts = wrap(printedText(node), width)));
  return starts;
}

function printedText(node: Node): string {
  const { type } = lineOf(node);
  if (type === 'character') return cueText(node);
  return elementLayouts[type].capitals ? capitals(textOf(node)) : textOf(node);
}

function widthOf(type: ElementType, paper: PaperSize): number {
  const { indent, width } = elementLayouts[type];
  return Math.floor(width ?? paper.columns - indent * (elementLayouts[type].boxed ? 2 : 1));
}

/** How many rows a line's words take up on the page, with the gap above them. One that's still blank doesn't take any. */
export function rowsOfLine(line: Node, paper: PaperSize): number {
  const { type } = lineOf(line);
  if (textOf(line).trim() === '') return 0;
  const { boxed, space } = elementLayouts[type];
  // What somebody says goes straight under their name.
  return wrapLine(line, widthOf(type, paper)).length + (boxed ? 2 : 0) + (isSpeech(type) ? 0 : space);
}

function dualWidth(type: ElementType, paper: PaperSize): number {
  const { indent, trim } = dualLayouts[type] ?? { indent: 0, trim: 0 };
  return dualColumns(paper) - indent - trim;
}

function dualHeight(side: Node, paper: PaperSize): number {
  let height = 0;
  side.forEach((line) => {
    height += wrapLine(line, dualWidth(lineOf(line).type, paper)).length;
  });
  return height;
}

function toBlocks(
  doc: Node,
  paper: PaperSize,
  sceneNumbers: Map<string, string> | undefined,
  stacked: number[],
): Block[] {
  const { printNotes } = settingsOf(doc);
  const blocks: Block[] = [];
  let sceneCount = 0;
  let speaker: string | null = null;

  const numberFor = (id: string) => sceneNumbers?.get(id) ?? String(++sceneCount);

  const addLine = (node: Node, pos: number) => {
    const { id, type } = lineOf(node);
    if (type === 'note' && !printNotes) return;
    if (type === 'character') speaker = cueText(node);
    else if (!isSpeech(type)) speaker = null;

    const previous = blocks.at(-1)?.type ?? undefined;
    const followsSpeech = isSpeech(type) && (previous === 'character' || isSpeech(previous));
    const starts = wrapLine(node, widthOf(type, paper));
    const pad = elementLayouts[type].boxed ? 1 : 0;
    blocks.push({
      pos,
      node,
      kind: 'line',
      type,
      starts,
      height: starts.length + pad * 2,
      pad,
      space: followsSpeech ? 0 : elementLayouts[type].space,
      speaker: isSpeech(type) ? speaker : null,
      sceneNumber: type === 'scene' ? numberFor(id) : undefined,
    });
  };

  doc.forEach((node, pos) => {
    if (node.type.name === 'line') return addLine(node, pos);
    speaker = null;
    if (node.type.name === 'omitted') {
      blocks.push({
        pos,
        node,
        kind: 'omitted',
        type: null,
        starts: [0],
        height: 1,
        pad: 0,
        space: elementLayouts.scene.space,
        speaker: null,
        sceneNumber: numberFor(node.attrs.id),
      });
      return;
    }
    const height = Math.max(dualHeight(node.child(0), paper), dualHeight(node.child(1), paper));
    if (height > paper.rows) {
      stacked.push(pos);
      node.forEach((side, sideOffset) =>
        side.forEach((line, offset) => addLine(line, pos + sideOffset + offset + 2)),
      );
      return;
    }
    blocks.push({ pos, node, kind: 'dual', type: null, starts: [0], height, pad: 0, space: 1, speaker: null });
  });
  return blocks;
}

/** These only make sense with whatever comes after them. */
const leadsIn = new Set<ElementType | null>([
  'scene',
  'subheader',
  'intercut',
  'shot',
  'fade',
  'character',
  'parenthetical',
]);

/** Whether a new page can start at this row without stranding a heading, a cue or a single row. */
function canBreakAt(blocks: Block[], index: number, row: number): boolean {
  const block = blocks[index]!;
  if (row > 0) {
    const canSplit =
      block.kind === 'line' && !leadsIn.has(block.type) && block.type !== 'transition' && !block.pad;
    return canSplit && row >= 2 && block.height - row >= 2;
  }
  const previous = blocks[index - 1];
  if (!previous || block.type === 'transition') return false;
  return !leadsIn.has(previous.type);
}

/** Whether a break here is partway through what someone's saying. */
function speakerAt(blocks: Block[], index: number, row: number): string | null {
  const block = blocks[index]!;
  if (row > 0) return block.speaker;
  return block.speaker && blocks[index - 1]?.speaker === block.speaker && block.space === 0
    ? block.speaker
    : null;
}

export function layOut(doc: Node, options: { numbers?: Map<string, string> } = {}): Layout {
  const settings = settingsOf(doc);
  const paper = papers[settings.paper];
  const stacked: number[] = [];
  const blocks = toBlocks(doc, paper, options.numbers, stacked);

  const locks = findLocks(blocks, settings.lockedPages);
  const lastLock = Math.max(-1, ...locks.keys());

  const pages: PageContents[] = [];
  const labels = ['1'];
  const starts: LockedPage[] = [];
  const breaks: PageBreak[] = [];

  let index = 0;
  let row = 0;
  let speaker: string | null = null;
  let emptyRowsAtEnd = 0;

  do {
    const startIndex = index;
    const startRow = row;
    const top: number = speaker ? 1 : 0;
    let used: number = top;
    let best: Place | null = null;
    let isFull = false;
    let lock: string | undefined;

    while (index < blocks.length && !isFull) {
      const block = blocks[index]!;
      while (row < block.height) {
        const isTop = used === top;
        const isStart = index === startIndex && row === startRow;
        lock = isStart ? undefined : locks.get(index)?.get(row);
        if (lock) {
          best = { index, row, used };
          isFull = true;
          break;
        }
        if (!isTop && canBreakAt(blocks, index, row)) {
          const needed = speakerAt(blocks, index, row) ? 1 : 0;
          if (used + needed <= paper.rows) best = { index, row, used };
        }
        const space = row === 0 && !isTop ? block.space : 0;
        if (used + space + 1 > paper.rows) {
          isFull = true;
          break;
        }
        used += space + 1;
        row++;
      }
      if (!isFull) {
        index++;
        row = 0;
      }
    }

    // Something taller than a whole page has nowhere good to break, so it breaks where it's full.
    const end: Place = isFull ? (best ?? { index, row, used }) : { index: blocks.length, row: 0, used };
    const nextSpeaker: string | null = isFull ? speakerAt(blocks, end.index, end.row) : null;
    const hasMore = nextSpeaker !== null && end.used < paper.rows;
    pages.push({
      pieces: placePieces(blocks, startIndex, startRow, end, top),
      speaker,
      moreRow: hasMore ? end.used : null,
      startPos: blocks[startIndex] ? positionOf(blocks[startIndex], startRow) : 0,
    });
    if (isFull) {
      const block = blocks[end.index]!;
      const pos = positionOf(block, end.row);
      const label = lock ?? labelAfter(labels.at(-1)!, startIndex < lastLock || end.index < lastLock);
      labels.push(label);
      starts.push({ id: idOf(block), offset: end.row > 0 ? pos - block.pos - 1 : 0, label });
      breaks.push({
        pos,
        inside: end.row > 0,
        emptyRows: paper.rows - end.used - (hasMore ? 1 : 0),
        speaker: nextSpeaker,
        hasMore,
        label,
      });
    }
    ({ index, row } = end);
    speaker = nextSpeaker;
    emptyRowsAtEnd = paper.rows - end.used;
  } while (index < blocks.length);

  pages[0]!.startPos = 0;

  const pageAt = (pos: number) => {
    let low = 0;
    let high = pages.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (pages[middle]!.startPos <= pos) low = middle;
      else high = middle - 1;
    }
    return low + 1;
  };

  return {
    paper,
    pageCount: pages.length,
    emptyRowsAtEnd,
    breaks,
    labels,
    starts,
    scenes: measureScenes(blocks, paper, pageAt),
    numbers: new Map(
      blocks.flatMap(({ node, sceneNumber }) => (sceneNumber ? [[node.attrs.id, sceneNumber]] : [])),
    ),
    stacked,
    pageAt,
    rowsOn: (page) => rowsOnPage(pages[page - 1]!, paper, settings),
    rowAt: (pos) => {
      const page = pageAt(pos);
      const { pieces, speaker } = pages[page - 1]!;
      const piece = pieces.find(({ block }) => block.pos < pos && pos < block.pos + block.node.nodeSize);
      const place = piece && rowsOf(piece, paper).findLast((row) => row.pos < pos && pos < row.pos + row.line.nodeSize && row.from <= pos - row.pos - 1);
      if (!place) return null;
      const last = pieces.at(-1)!;
      const end = last.y + last.to - last.from - 1;
      return {
        ...place,
        page,
        isAfterBreak: speaker !== null && place.y === 1,
        isBeforeBreak: Boolean(pages[page]?.speaker) && place.y === end,
      };
    },
    wordsAt: (from, to) => {
      const found: WordsOnRow[] = [];
      for (let page = pageAt(from); page <= pageAt(to); page++) {
        for (const piece of pages[page - 1]!.pieces) {
          const { pos, node } = piece.block;
          if (pos >= to || pos + node.nodeSize <= from) continue;
          for (const row of rowsOf(piece, paper)) {
            const [text, start] = [printedText(row.line), row.pos + 1];
            const [first, last] = [Math.max(row.from, from - start), Math.min(row.to, to - start)];
            const words = text.slice(first, last).trimEnd();
            const blank = words.length - words.trimStart().length;
            if (last <= first || !words) continue;
            const left = row.column + columns(text.slice(row.from, first + blank));
            found.push({
              page, y: row.y, from: start + first + blank, to: start + first + words.length, left, right: left + columns(words.trimStart()),
            });
          }
        }
      }
      return found;
    },
  };
}

/** Every row of the script in part of a page. */
function rowsOf({ block, from, to, y }: Piece, paper: PaperSize): Omit<RowPlace, 'page' | 'isAfterBreak' | 'isBeforeBreak'>[] {
  const rowsIn = (line: Node, pos: number, starts: number[]) =>
    starts.map((start, row) => ({ pos, line, row, from: start, to: starts[row + 1] ?? line.content.size }));
  if (block.kind === 'line') {
    const { indent, right: isRight } = elementLayouts[block.type!];
    const speech = elementLayouts.dialogue;
    const text = isRight ? printedText(block.node) : '';
    return rowsIn(block.node, block.pos, block.starts).flatMap((found) => {
      const row = found.row + block.pad;
      if (row < from || row >= to) return [];
      const column = isRight ? Math.max(0, paper.columns - columns(text.slice(found.from, found.to).trimEnd())) : indent;
      return [{ ...found, y: y + row - from, column, left: speech.indent, right: speech.indent + speech.width! }];
    });
  }
  const rows: ReturnType<typeof rowsOf> = [];
  if (block.kind === 'omitted') return rows;
  block.node.forEach((side, sideOffset, index) => {
    const left = index * (paper.columns - dualColumns(paper));
    let sideY = y;
    side.forEach((line, offset) => {
      const { type } = lineOf(line);
      const column = left + (dualLayouts[type]?.indent ?? 0);
      for (const found of rowsIn(line, block.pos + sideOffset + offset + 2, wrapLine(line, dualWidth(type, paper)))) {
        rows.push({ ...found, y: sideY++, column, left, right: left + dualColumns(paper) });
      }
    });
  });
  return rows;
}

function positionOf(block: Block, row: number): number {
  if (row === 0) return block.pos;
  const start = block.starts[Math.min(row - block.pad, block.starts.length - 1)]!;
  return block.pos + 1 + Math.min(start, block.node.content.size);
}

const idOf = ({ node, kind }: Block): string =>
  kind === 'dual' ? node.child(0).child(0).attrs.id : node.attrs.id;

/** Finds where the locked pages start now. The words may have moved since they were locked. */
function findLocks(blocks: Block[], locked: LockedPage[] | null): Map<number, Map<number, string>> {
  const locks = new Map<number, Map<number, string>>();
  if (!locked?.length) return locks;
  const places = new Map(blocks.map((block, index) => [idOf(block), index]));
  for (const { id, offset, label } of locked) {
    const index = places.get(id);
    if (index === undefined) continue;
    const { starts, pad } = blocks[index]!;
    const row = offset === 0 ? 0 : starts.findLastIndex((start) => start <= offset) + pad;
    const rows = locks.get(index) ?? new Map<number, string>();
    locks.set(index, rows.set(row, label));
  }
  return locks;
}

/** 4 after 3, or 3A when page 4 is locked and comes later. */
function labelAfter(label: string, isBeforeLock: boolean): string {
  const [, number, letters] = /^(\d+)([A-Z]*)$/.exec(label)!;
  if (!isBeforeLock) return String(Number(number) + 1);
  if (!letters) return `${number}A`;
  return letters.endsWith('Z') ? `${number}${letters}A` : number + letters.slice(0, -1) + String.fromCharCode(letters.charCodeAt(letters.length - 1) + 1);
}

function placePieces(
  blocks: Block[],
  startIndex: number,
  startRow: number,
  end: { index: number; row: number },
  top: number,
): Piece[] {
  const pieces: Piece[] = [];
  let y = top;
  for (let index = startIndex; index <= end.index && index < blocks.length; index++) {
    const block = blocks[index]!;
    const from = index === startIndex ? startRow : 0;
    const to = index === end.index ? end.row : block.height;
    if (to <= from) continue;
    if (y > top && from === 0) y += block.space;
    pieces.push({ block, from, to, y });
    y += to - from;
  }
  return pieces;
}

function measureScenes(
  blocks: Block[],
  paper: PaperSize,
  pageAt: (pos: number) => number,
): Map<string, SceneLength> {
  const scenes = new Map<string, SceneLength>();
  let current: { id: string; page: number; rows: number } | null = null;
  const finish = () => {
    if (!current) return;
    const eighths = Math.max(1, Math.round((current.rows / paper.rows) * 8));
    scenes.set(current.id, { page: current.page, eighths });
  };
  for (const block of blocks) {
    if (block.sceneNumber !== undefined) {
      finish();
      current = { id: block.node.attrs.id, page: pageAt(block.pos), rows: 0 };
    }
    if (current) current.rows += block.height + block.space;
  }
  finish();
  return scenes;
}

/** How many pages are filled, counting only the part of the last one that's used. */
export const pagesUsed = ({ pageCount, emptyRowsAtEnd, paper }: Layout): number => pageCount - emptyRowsAtEnd / paper.rows;

/** "1 3/8", the way page lengths are written on set. */
export function formatEighths(eighths: number): string {
  const whole = Math.floor(eighths / 8);
  const rest = eighths % 8;
  return [whole || '', rest ? `${rest}/8` : ''].filter(Boolean).join(' ');
}

/** The cue at the top of the page a speech carries on to. A very long name is shortened to fit. */
export function continuedCue(speaker: string, paper: PaperSize): string {
  if (speaker.endsWith(continued)) return speaker;
  const room = Math.floor(paper.columns - elementLayouts.character.indent) - continued.length;
  return speaker.slice(0, room).trimEnd() + continued;
}

const plain = (text: string): Span => ({ text, bold: false, italic: false, underline: false });

type Printed = Pick<ScriptSettings, 'sceneNumbers' | 'boldHeadings'>;

interface DrawnPage {
  page: PageContents;
  paper: PaperSize;
  settings: Printed;
  rows: Row[];
}

/** What each page had on it last time, by the first thing on it. While you type, nearly all of them are the same. */
const drawnPages = new WeakMap<Node, DrawnPage>();

function rowsOnPage(page: PageContents, paper: PaperSize, { sceneNumbers, boldHeadings }: Printed): Row[] {
  const first = page.pieces[0]?.block.node;
  const drawn = first && drawnPages.get(first);
  if (drawn?.paper === paper && drawn.settings.sceneNumbers === sceneNumbers && drawn.settings.boldHeadings === boldHeadings && isSamePage(drawn.page, page)) {
    return drawn.rows;
  }
  const settings = { sceneNumbers, boldHeadings };
  const rows = drawPage(page, paper, settings);
  if (first) drawnPages.set(first, { page, paper, settings, rows });
  return rows;
}

const isSamePage = (one: PageContents, other: PageContents): boolean =>
  one.speaker === other.speaker &&
  one.moreRow === other.moreRow &&
  one.pieces.length === other.pieces.length &&
  one.pieces.every(({ block, from, to, y }, index) => {
    const piece = other.pieces[index]!;
    return block.node === piece.block.node && block.sceneNumber === piece.block.sceneNumber && from === piece.from && to === piece.to && y === piece.y;
  });

function drawPage(page: PageContents, paper: PaperSize, { sceneNumbers, boldHeadings }: Printed): Row[] {
  const rows: Row[] = [];
  const cueColumn = elementLayouts.character.indent;
  if (page.speaker) {
    const text = continuedCue(page.speaker, paper);
    rows.push({ y: 0, column: cueColumn, spans: [plain(text)] });
  }

  for (const { block, from, to, y } of page.pieces) {
    const sceneNumber = sceneNumbers ? block.sceneNumber : undefined;
    if (block.kind === 'omitted') {
      rows.push({ y, column: 0, spans: [plain('OMITTED')], sceneNumber });
    } else if (block.kind === 'dual') {
      block.node.forEach((side, _offset, sideIndex) => {
        const left = sideIndex * (paper.columns - dualColumns(paper));
        let sideY = y;
        side.forEach((line) => {
          const { type, revision: changed } = lineOf(line);
          const revision = changed ?? undefined;
          const starts = wrapLine(line, dualWidth(type, paper));
          const column = left + (dualLayouts[type]?.indent ?? 0);
          starts.forEach((_start, row) => {
            rows.push({ y: sideY++, column, spans: spansOf(line, starts, row), revision });
          });
        });
      });
    } else {
      const { indent, right, label } = elementLayouts[block.type!];
      if (block.pad) rows.push({ y, column: 0, spans: [], box: to - from });
      if (label && from === 0) rows.push({ y, column: 0, spans: [plain(label)] });
      for (let row = from; row < to; row++) {
        const textRow = row - block.pad;
        if (textRow < 0 || textRow >= block.starts.length) continue;
        const spans = spansOf(block.node, block.starts, textRow, boldHeadings);
        const width = spans.reduce((total, { text }) => total + columns(text), 0);
        rows.push({
          y: y + row - from,
          column: right ? Math.max(0, paper.columns - width) : indent,
          spans,
          sceneNumber: row === 0 ? sceneNumber : undefined,
          revision: lineOf(block.node).revision ?? undefined,
        });
      }
    }
  }
  if (page.moreRow !== null) rows.push({ y: page.moreRow, column: cueColumn, spans: [plain(more)] });
  return rows;
}

/** The words on one wrapped row, split wherever the bold, italic or underline changes. */
function spansOf(line: Node, starts: number[], row: number, boldHeadings = true): Span[] {
  const from = starts[row]!;
  const to = starts[row + 1] ?? Infinity;
  const { type, vo } = lineOf(line);
  const spans: Span[] = [];
  const { capitals: isCapitals, bold, italic } = elementLayouts[type];

  line.forEach((node, offset) => {
    const text = (node.text ?? '').slice(Math.max(0, from - offset), Math.max(0, to - offset));
    if (!text) return;
    const has = (mark: string) => node.marks.some(({ type }) => type.name === mark);
    const span: Span = {
      text: isCapitals ? capitals(text) : text,
      bold: Boolean(bold && boldHeadings) || has('bold'),
      italic: Boolean(italic) || has('italic'),
      underline: has('underline'),
    };
    // Words you've tagged are still printed as part of the words around them.
    const last = spans.at(-1);
    const isSame = last && last.bold === span.bold && last.italic === span.italic && last.underline === span.underline;
    if (isSame) last.text += span.text;
    else spans.push(span);
  });

  if (type === 'character' && vo) {
    const size = line.content.size;
    const mark = voiceoverMark.slice(Math.max(0, from - size), Math.max(0, to - size));
    if (mark) spans.push(plain(mark));
  }

  // Spaces at the end of a row aren't printed.
  while (spans.length > 0) {
    const last = spans.at(-1)!;
    last.text = last.text.trimEnd();
    if (last.text) break;
    spans.pop();
  }
  return spans;
}
