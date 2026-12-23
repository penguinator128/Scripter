import type { PaperSize } from '../script/layout';
import type { Sheet, Sheets } from '../script/sheets';

/** How wide some words are at 1 point, in the font that paperwork is printed in. */
export type Measure = (text: string, isBold?: boolean) => number;

export interface PrintTools {
  measure: Measure;
  /** A picture's shape, or null if it isn't there. */
  sizeOf: (picture: string) => { width: number; height: number } | null;
}

export type Cell =
  | string
  /** `under` is smaller, below the rest. */
  | { text: string; isBold?: boolean; under?: string }
  | { picture: string }
  /** A box to tick with a pen, or one that's been ticked already. */
  | { isTicked: boolean };

export interface PrintColumn {
  title: string;
  /** Exactly this wide, in points. */
  width?: number;
  /** Otherwise, how much of the space that's left it gets compared with the others. */
  share?: number;
}

export interface PrintGroup {
  title?: string;
  /** A small bar beside the title, such as a category's colour. */
  colour?: string;
  rows: Cell[][];
}

export type Block =
  | { kind: 'heading'; text: string; detail?: string }
  | { kind: 'text'; text: string }
  /** Short facts next to each other, such as Time of day: Night. */
  | { kind: 'facts'; facts: [name: string, value: string][] }
  | { kind: 'table'; columns: PrintColumn[]; groups: PrintGroup[] }
  /** Boxes side by side, each with a title and some lines. An empty one leaves room to write. */
  | { kind: 'boxes'; boxes: { title: string; colour?: string; lines: string[] }[] }
  | { kind: 'new-page' };

/** Something to print that isn't the script, such as a packing list. */
export interface Paperwork {
  title: string;
  detail?: string;
  /** Along the bottom of every page, beside the page number. */
  footer: string;
  blocks: Block[];
}

/** A cell that's been measured, and its words broken into rows. */
interface LaidCell {
  cell: Cell;
  height: number;
  rows: string[];
  below: string[];
  isBold: boolean;
  /** How wide its picture is, if it has one. */
  width: number;
}
interface LaidRow {
  parts: LaidCell[];
  height: number;
}

const margin = 40;
const ink = '#141414';
const quiet = '#666666';
const hairline = '#d4d4d4';
const body = 9;
const small = 7.5;
/** From one row of words to the next, compared with their size. */
const leading = 1.38;
/** From the top of a row down to the line the letters sit on. */
const drop = 1.02;
const padding = 4.5;
const pictureSize = 54;
const boxesAcross = 3;
const boxGap = 8;

/** Breaks words into rows that fit. A word that's too long for a whole row is split. */
export function wrapText(text: string, room: number, size: number, measure: Measure, isBold = false): string[] {
  const width = (words: string) => measure(words, isBold) * size;
  return text.split('\n').flatMap((paragraph) => {
    const rows: string[] = [];
    let row = '';
    for (const word of paragraph.trim().split(/\s+/)) {
      const longer = row ? `${row} ${word}` : word;
      if (width(longer) <= room) {
        row = longer;
        continue;
      }
      if (row) rows.push(row);
      row = '';
      for (const character of word) {
        if (row && width(row + character) > room) {
          rows.push(row);
          row = '';
        }
        row += character;
      }
    }
    return [...rows, row];
  });
}

/**
 * Shares a page's width between columns. Each one gets room for its longest word if it can, so
 * words aren't broken in half, and what's left is shared out.
 */
export function shareOut(columns: { least: number; share: number }[], room: number): number[] {
  const kept = new Set(columns.filter(({ share }) => share === 0));
  for (;;) {
    const left = room - [...kept].reduce((total, { least }) => total + least, 0);
    const shares = columns.reduce((total, column) => total + (kept.has(column) ? 0 : column.share), 0);
    const widthOf = (column: { least: number; share: number }) => (kept.has(column) ? column.least : (left * column.share) / shares);
    const tight = columns.filter((column) => !kept.has(column) && widthOf(column) < column.least);
    // Nothing's too narrow, or there isn't enough room for everybody and it has to be shared anyway.
    const needed = tight.reduce((total, { least }) => total + least, 0);
    if (tight.length === 0 || needed > left * 0.9) return columns.map(widthOf);
    for (const column of tight) kept.add(column);
  }
}

/** Lays paperwork out on pages. Everything's kept: whatever doesn't fit goes on to the next page. */
export function printPaperwork(work: Paperwork, paper: PaperSize, { measure, sizeOf }: PrintTools): Sheets {
  const sheets: Sheet[] = [];
  const room = paper.width - margin * 2;
  const bottom = paper.height - margin - 14;
  let sheet!: Sheet;
  let y = 0;

  const write = (text: string, x: number, top: number, how: { size?: number; isBold?: boolean; colour?: string } = {}) => {
    const { size = body, isBold = false, colour = ink } = how;
    if (!text) return;
    const spans = [{ text, bold: isBold, italic: false, underline: false }];
    sheet.texts.push({ x, y: top + size * drop, spans, size, font: 'sans', colour });
  };
  const rule = (top: number, x = margin, width = room, colour = hairline) =>
    sheet.boxes.push({ x, y: top, width, height: 0.6, fill: colour });
  const shorten = (text: string, space: number, size: number, isBold = false) => {
    if (measure(text, isBold) * size <= space) return text;
    let short = text;
    while (short && measure(`${short}…`, isBold) * size > space) short = short.slice(0, -1);
    return `${short.trimEnd()}…`;
  };

  const widestWord = (text: string, size: number, isBold = false) =>
    text.split(/\s+/).reduce((widest, word) => Math.max(widest, measure(word, isBold) * size), 0);
  const widestIn = (cell: Cell): number => {
    if (typeof cell === 'string') return widestWord(cell, body);
    if (!('text' in cell)) return 0;
    return Math.max(widestWord(cell.text, body, cell.isBold), widestWord(cell.under ?? '', small + 0.5));
  };

  const newPage = () => {
    sheet = { texts: [], boxes: [], images: [] };
    sheets.push(sheet);
    y = margin;
    if (sheets.length > 1) {
      write(shorten(work.title, room, small), margin, y, { size: small, colour: quiet });
      y += 12;
      rule(y);
      y += 10;
    }
  };
  /** Goes to the next page if this much doesn't fit. A new page always has room for something. */
  const need = (height: number, onNewPage?: () => void) => {
    if (y + height <= bottom) return;
    newPage();
    onNewPage?.();
  };

  const drawTable = ({ columns, groups }: Extract<Block, { kind: 'table' }>) => {
    const rowsOfCells = groups.flatMap(({ rows }) => rows);
    const widths = shareOut(
      columns.map(({ title, width, share = 1 }, index) => {
        if (width) return { least: width, share: 0 };
        const longest = Math.max(widestWord(title, small, true), ...rowsOfCells.map((cells) => widestIn(cells[index]!)));
        return { least: longest + padding * 2, share };
      }),
      room,
    );
    const lefts = widths.map((_width, index) => margin + widths.slice(0, index).reduce((total, width) => total + width, 0));
    const titles = columns.map(({ title }, index) => wrapText(title, widths[index]! - padding * 2, small, measure, true));
    const titleHeight = Math.max(...titles.map((rows) => rows.length)) * small * leading + padding * 1.6;
    const drawTitles = () => {
      sheet.boxes.push({ x: margin, y, width: room, height: titleHeight, fill: '#efefef' });
      titles.forEach((rows, index) =>
        rows.forEach((row, line) =>
          write(row, lefts[index]! + padding, y + padding * 0.8 + line * small * leading, { size: small, isBold: true, colour: '#444444' }),
        ),
      );
      y += titleHeight;
    };

    // Every row's worked out first, so a heading is never left alone at the bottom of a page.
    const heightOf = (rows: string[], below: string[]) => rows.length * body * leading + below.length * (small + 0.5) * leading;
    const rowOf = (parts: LaidCell[]): LaidRow => ({
      parts,
      height: Math.max(body * leading, ...parts.map(({ height }) => height)) + padding * 2,
    });
    const layCell = (cell: Cell, space: number): LaidCell => {
      const laid = { cell, height: 0, rows: [], below: [], isBold: false, width: 0 };
      if (typeof cell === 'object' && 'isTicked' in cell) return { ...laid, height: 10 };
      if (typeof cell === 'object' && 'picture' in cell) {
        const shape = cell.picture ? sizeOf(cell.picture) : null;
        if (!shape) return laid;
        const scale = Math.min(space / shape.width, pictureSize / shape.height);
        return { ...laid, height: shape.height * scale, width: shape.width * scale };
      }
      const { text, isBold = false, under = '' } = typeof cell === 'string' ? { text: cell } : cell;
      const rows = text ? wrapText(text, space, body, measure, isBold) : [];
      const below = under ? wrapText(under, space, small + 0.5, measure) : [];
      return { ...laid, height: heightOf(rows, below), rows, below, isBold };
    };
    const layRow = (cells: Cell[]) => rowOf(cells.map((cell, index) => layCell(cell, widths[index]! - padding * 2)));
    const drawRow = ({ parts, height }: LaidRow) => {
      parts.forEach(({ cell, rows, below, isBold, width, ...part }, index) => {
        const [x, top] = [lefts[index]! + padding, y + padding];
        if (typeof cell === 'object' && 'isTicked' in cell) {
          if (part.height) sheet.boxes.push({ x, y: top + 1, width: 9, height: 9 });
          if (part.height && cell.isTicked) write('✓', x + 1, top, { isBold: true });
        } else if (typeof cell === 'object' && 'picture' in cell) {
          if (width) sheet.images.push({ x, y: top, width, height: part.height, data: cell.picture });
        } else {
          let at = top;
          for (const row of rows) {
            write(row, x, at, { isBold });
            at += body * leading;
          }
          for (const row of below) {
            write(row, x, at, { size: small + 0.5, colour: quiet });
            at += (small + 0.5) * leading;
          }
        }
      });
      y += height;
      rule(y);
    };
    /** A row that's taller than a page is written across as many as it needs. */
    const drawTall = (row: LaidRow) => {
      let { parts } = row;
      while (rowOf(parts).height > bottom - y) {
        const fits = Math.max(1, Math.floor((bottom - y - padding * 2) / (body * leading)));
        const first = parts.map((part) => {
          const rows = part.rows.slice(0, fits);
          return { ...part, rows, below: part.below.slice(0, fits - rows.length) };
        });
        drawRow({ parts: first, height: fits * body * leading + padding * 2 });
        parts = parts.map((part, index) => {
          const [rows, below] = [part.rows.slice(first[index]!.rows.length), part.below.slice(first[index]!.below.length)];
          return { ...part, rows, below, width: 0, height: heightOf(rows, below) };
        });
        newPage();
        drawTitles();
      }
      if (parts.some(({ height }) => height > 0)) drawRow(rowOf(parts));
    };

    const groupHeight = 22;
    need(titleHeight + groupHeight + body * leading + padding * 2);
    drawTitles();
    for (const { title, colour, rows } of groups) {
      const laid = rows.map(layRow);
      const whole = bottom - margin - 22 - titleHeight - groupHeight;
      const isTall = (row: LaidRow) => row.height > whole;
      if (title) {
        const first = laid[0];
        need(groupHeight + (first && !isTall(first) ? first.height : 0), drawTitles);
        if (colour) sheet.boxes.push({ x: margin, y: y + 6, width: 3, height: 12, fill: colour });
        const x = margin + (colour ? 8 : padding);
        write(shorten(title, room - 60, body + 1, true), x, y + 5.5, { size: body + 1, isBold: true });
        y += groupHeight;
        rule(y);
      }
      for (const row of laid) {
        if (isTall(row)) drawTall(row);
        else {
          need(row.height, drawTitles);
          drawRow(row);
        }
      }
    }
    y += 14;
  };

  const drawBoxes = ({ boxes }: Extract<Block, { kind: 'boxes' }>) => {
    const width = (room - boxGap * (boxesAcross - 1)) / boxesAcross;
    const titleHeight = 17;
    const lineHeight = body * leading;
    const least = 3;
    for (let start = 0; start < boxes.length; start += boxesAcross) {
      let across = boxes.slice(start, start + boxesAcross).map(({ title, colour, lines }) => ({
        title,
        colour,
        rows: lines.flatMap((line) => wrapText(line, width - padding * 2, body, measure)),
      }));
      // Longer boxes carry on over the page.
      for (;;) {
        need(titleHeight + least * lineHeight + padding * 2);
        const fits = Math.floor((bottom - y - titleHeight - padding * 2) / lineHeight);
        const shown = Math.min(fits, Math.max(least, ...across.map(({ rows }) => rows.length)));
        const height = titleHeight + shown * lineHeight + padding * 2;
        across.forEach(({ title, colour, rows }, index) => {
          const x = margin + index * (width + boxGap);
          sheet.boxes.push({ x, y, width, height, stroke: hairline });
          if (colour) sheet.boxes.push({ x, y, width, height: 3, fill: colour });
          write(shorten(title, width - padding * 2, small + 0.5, true), x + padding, y + 6, { size: small + 0.5, isBold: true, colour: '#444444' });
          rows.slice(0, shown).forEach((row, line) => write(row, x + padding, y + titleHeight + padding + line * lineHeight));
        });
        y += height + boxGap;
        if (!across.some(({ rows }) => rows.length > shown)) break;
        across = across.map((box) => ({ ...box, title: `${box.title} (continued)`, rows: box.rows.slice(shown) }));
      }
    }
    y += 6;
  };

  const drawBlock = (block: Block) => {
    if (block.kind === 'new-page') return newPage();
    if (block.kind === 'table') return drawTable(block);
    if (block.kind === 'boxes') return drawBoxes(block);
    if (block.kind === 'facts') {
      const facts = block.facts.filter(([, value]) => value);
      const across = facts.length === 5 ? 5 : 4;
      const width = room / across;
      for (let start = 0; start < facts.length; start += across) {
        const laid = facts.slice(start, start + across).map(([name, value]) => [name, wrapText(value, width - 8, body, measure)] as const);
        const height = small * leading + Math.max(...laid.map(([, rows]) => rows.length)) * body * leading + 7;
        need(height);
        laid.forEach(([name, rows], index) => {
          const x = margin + index * width;
          write(name, x, y, { size: small, colour: quiet });
          rows.forEach((row, line) => write(row, x, y + small * leading + line * body * leading));
        });
        y += height;
      }
      return;
    }
    const isHeading = block.kind === 'heading';
    const size = isHeading ? 13 : body;
    const rows = wrapText(block.text, room, size, measure, isHeading);
    // A heading stays with whatever comes after it.
    if (isHeading) need(rows.length * size * leading + 60);
    for (const row of rows) {
      need(size * leading);
      write(row, margin, y, { size, isBold: isHeading });
      y += size * leading;
    }
    if (isHeading && block.detail) {
      write(shorten(block.detail, room, body), margin, y, { colour: quiet });
      y += body * leading;
    }
    y += isHeading ? 6 : 8;
  };

  newPage();
  for (const row of wrapText(work.title, room, 18, measure, true)) {
    write(row, margin, y, { size: 18, isBold: true });
    y += 18 * 1.25;
  }
  for (const row of work.detail ? wrapText(work.detail, room, body + 0.5, measure) : []) {
    write(row, margin, y, { size: body + 0.5, colour: quiet });
    y += (body + 0.5) * leading;
  }
  y += 10;
  work.blocks.forEach(drawBlock);

  sheets.forEach((one, index) => {
    sheet = one;
    const pageNumber = `${index + 1} of ${sheets.length}`;
    const top = paper.height - margin - 4;
    write(shorten(work.footer, room - 80, small), margin, top, { size: small, colour: quiet });
    write(pageNumber, paper.width - margin - measure(pageNumber) * small, top, { size: small, colour: quiet });
  });
  return { paper, sheets };
}
