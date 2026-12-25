import { body, leading, margin, type Measure, type Printer, quiet, small } from './printer';

// Tables that can go on for as many pages as they like. Their headings are on every one.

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
  /** As narrow as it can be. Without room for that, what's in it goes along the bottom of each row. */
  least?: number;
  /** For something short, such as a time, that's harder to read over two rows. */
  isOneRow?: boolean;
}

export interface PrintRow {
  cells: Cell[];
  /** Whatever didn't fit in a column, written along the bottom of the row. */
  more?: [name: string, value: string][];
}

export interface PrintGroup {
  title?: string;
  /** Something short on the right, such as how many there are. */
  detail?: string;
  /** A small bar beside the title, such as a category's colour. */
  colour?: string;
  rows: PrintRow[];
}

export interface PrintTable {
  kind: 'table';
  columns: PrintColumn[];
  groups: PrintGroup[];
}

/** A cell that's been measured, and its words broken into rows. */
interface LaidCell {
  cell: Cell;
  height: number;
  rows: string[];
  below: string[];
  isBold: boolean;
}
interface LaidRow {
  parts: LaidCell[];
  /** The words under all of them, and how tall everything is together. */
  more: string[];
  height: number;
}

export const padding = 4.5;
export const pictureSize = 54;
const underSize = small + 0.5;
const groupHeight = 22;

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

const widestWord = (measure: Measure, text: string, size: number, isBold = false) =>
  text.split(/\s+/).reduce((widest, word) => Math.max(widest, measure(word, isBold) * size), 0);

function widestIn(measure: Measure, cell: Cell, isOneRow: boolean): number {
  if (typeof cell === 'string') return isOneRow ? Math.max(...cell.split('\n').map((row) => measure(row) * body)) : widestWord(measure, cell, body);
  if (!('text' in cell)) return 0;
  return Math.max(widestWord(measure, cell.text, body, cell.isBold), widestWord(measure, cell.under ?? '', underSize));
}

/** How narrow each column can be, going by the longest word in it. */
function leastWidths({ columns, groups }: Omit<PrintTable, 'kind'>, measure: Measure) {
  const rows = groups.flatMap(({ rows }) => rows);
  return columns.map(({ title, width, share = 1, least = 0, isOneRow = false }, index) => {
    if (width) return { least: width, share: 0 };
    const longest = Math.max(widestWord(measure, title, small, true), ...rows.map(({ cells }) => widestIn(measure, cells[index]!, isOneRow)));
    return { least: Math.max(least, longest + padding * 2), share };
  });
}

/** Whether every column could have as much room as it needs. */
export const fitsAcross = (table: Omit<PrintTable, 'kind'>, room: number, measure: Measure): boolean =>
  leastWidths(table, measure).reduce((total, { least }) => total + least, 0) <= room;

const textIn = (cell: Cell): string =>
  typeof cell === 'string' ? cell : 'text' in cell ? [cell.text, cell.under ?? ''].filter(Boolean).join(', ') : 'isTicked' in cell && cell.isTicked ? 'Yes' : '';

/** Keeps the columns there's room for, in order. Anything in the others is written along the bottom of its row. */
function makeRoom(table: PrintTable, room: number, measure: Measure): PrintTable {
  const { columns, groups } = table;
  const widths = leastWidths(table, measure).map(({ least }) => least);
  const isFixed = (index: number) => columns[index]!.least === undefined;
  let left = room - widths.reduce((total, width, index) => total + (isFixed(index) ? width : 0), 0);
  const isKept = widths.map((width, index) => {
    if (isFixed(index)) return true;
    if (width > left) return false;
    left -= width;
    return true;
  });
  if (isKept.every(Boolean)) return table;
  const keep = <T>(all: T[]) => all.filter((_one, index) => isKept[index]);
  const rowOf = ({ cells, more = [] }: PrintRow): PrintRow => {
    const moved = cells.flatMap((cell, index): [string, string][] => (isKept[index] || !textIn(cell) ? [] : [[columns[index]!.title, textIn(cell)]]));
    return { cells: keep(cells), more: [...moved, ...more] };
  };
  return { ...table, columns: keep(columns), groups: groups.map((group) => ({ ...group, rows: group.rows.map(rowOf) })) };
}

export function drawTable(printer: Printer, table: PrintTable): void {
  const { room, bottom, tools } = printer;
  const { columns, groups } = makeRoom(table, room, tools.measure);
  const everyRow = groups.flatMap(({ rows }) => rows);
  const widths = shareOut(leastWidths({ columns, groups }, tools.measure), room);
  const lefts = widths.map((_width, index) => margin + widths.slice(0, index).reduce((total, width) => total + width, 0));
  const titles = columns.map(({ title }, index) => printer.wrap(title, widths[index]! - padding * 2, { size: small, isBold: true }));
  const titleHeight = Math.max(...titles.map((rows) => rows.length)) * small * leading + padding * 1.6;
  const drawTitles = () => {
    printer.sheet.boxes.push({ x: margin, y: printer.y, width: room, height: titleHeight, fill: '#efefef' });
    titles.forEach((rows, index) =>
      printer.writeRows(rows, lefts[index]! + padding, printer.y + padding * 0.8, { size: small, isBold: true, colour: '#444444' }),
    );
    printer.y += titleHeight;
  };

  // Every row's worked out first, so a heading is never left alone at the bottom of a page.
  const heightOf = (rows: string[], below: string[]) => rows.length * body * leading + below.length * underSize * leading;
  const moreHeight = (more: string[]) => (more.length > 0 ? more.length * underSize * leading + 1 : 0);
  const rowOf = (parts: LaidCell[], more: string[]): LaidRow => ({
    parts,
    more,
    height: Math.max(body * leading, ...parts.map(({ height }) => height)) + moreHeight(more) + padding * 2,
  });
  const layCell = (cell: Cell, space: number): LaidCell => {
    const laid = { cell, height: 0, rows: [], below: [], isBold: false };
    if (typeof cell === 'object' && 'isTicked' in cell) return { ...laid, height: 10 };
    if (typeof cell === 'object' && 'picture' in cell) {
      const shape = cell.picture ? printer.tools.sizeOf(cell.picture) : null;
      return shape ? { ...laid, height: Math.min(pictureSize, (space / shape.width) * shape.height) } : laid;
    }
    const { text, isBold = false, under = '' } = typeof cell === 'string' ? { text: cell } : cell;
    const rows = text ? printer.wrap(text, space, { isBold }) : [];
    const below = under ? printer.wrap(under, space, { size: underSize }) : [];
    return { ...laid, height: heightOf(rows, below), rows, below, isBold };
  };
  // A box to tick or a picture stays clear, and everything else in the row lines up with the words.
  const indent = columns.findIndex((_column, index) => everyRow.some(({ cells }) => typeof cells[index] === 'string' || 'text' in Object(cells[index])));
  const moreLeft = lefts[Math.max(0, indent)]! + padding;
  const layRow = ({ cells, more = [] }: PrintRow) =>
    rowOf(
      cells.map((cell, index) => layCell(cell, widths[index]! - padding * 2)),
      more.length > 0
        ? printer.wrap(more.map(([name, value]) => `${name}: ${value.replace(/\s+/g, ' ').trim()}`).join(' · '), margin + room - moreLeft - padding, { size: underSize })
        : [],
    );
  const drawRow = ({ parts, more, height }: LaidRow) => {
    parts.forEach(({ cell, rows, below, isBold, height: tall }, index) => {
      const [x, top] = [lefts[index]! + padding, printer.y + padding];
      if (typeof cell === 'object' && 'isTicked' in cell) {
        if (tall) printer.sheet.boxes.push({ x, y: top + 1, width: 9, height: 9 });
        if (tall && cell.isTicked) printer.write('✓', x + 1, top, { isBold: true });
      } else if (typeof cell === 'object' && 'picture' in cell) {
        if (tall) printer.picture(cell.picture, x, top, { width: widths[index]! - padding * 2, height: pictureSize });
      } else {
        const under = printer.writeRows(rows, x, top, { isBold });
        printer.writeRows(below, x, under, { size: underSize, colour: quiet });
      }
    });
    printer.writeRows(more, moreLeft, printer.y + height - padding - moreHeight(more) + 1, { size: underSize, colour: quiet });
    printer.y += height;
    printer.rule(printer.y);
  };
  /** A row that's taller than a page is written across as many as it needs. */
  const drawTall = (row: LaidRow) => {
    let { parts, more } = row;
    while (rowOf(parts, more).height > bottom - printer.y) {
      const fits = Math.max(1, Math.floor((bottom - printer.y - padding * 2) / (body * leading)));
      const hasMore = parts.some((part) => part.rows.length + part.below.length > fits);
      const first = parts.map((part) => {
        const rows = part.rows.slice(0, fits);
        return { ...part, rows, below: part.below.slice(0, fits - rows.length) };
      });
      // What goes under them all is written once they've finished.
      const extra = hasMore ? [] : more.slice(0, Math.max(0, fits - Math.max(...parts.map(({ rows, below }) => rows.length + below.length))));
      drawRow({ parts: first, more: extra, height: fits * body * leading + padding * 2 });
      more = more.slice(extra.length);
      parts = parts.map((part, index) => {
        const [rows, below] = [part.rows.slice(first[index]!.rows.length), part.below.slice(first[index]!.below.length)];
        return { ...part, rows, below, height: heightOf(rows, below) };
      });
      printer.newPage();
      drawTitles();
    }
    if (more.length > 0 || parts.some(({ height }) => height > 0)) drawRow(rowOf(parts, more));
  };

  printer.need(titleHeight + groupHeight + body * leading + padding * 2);
  drawTitles();
  const whole = printer.wholePage - titleHeight - groupHeight;
  const isTall = (row: LaidRow) => row.height > whole;
  for (const { title, detail = '', colour, rows } of groups) {
    const laid = rows.map(layRow);
    if (title) {
      const first = laid[0];
      printer.need(groupHeight + (first && !isTall(first) ? first.height : 0), drawTitles);
      if (colour) printer.sheet.boxes.push({ x: margin, y: printer.y + 6, width: 3, height: 12, fill: colour });
      const x = margin + (colour ? 8 : padding);
      const detailWidth = printer.widthOf(detail, { size: small + 0.5 });
      printer.write(printer.shorten(title, room - detailWidth - 30, body + 1, true), x, printer.y + 5.5, { size: body + 1, isBold: true });
      printer.write(detail, margin + room - padding - detailWidth, printer.y + 7, { size: small + 0.5, colour: quiet });
      printer.y += groupHeight;
      printer.rule(printer.y);
    }
    for (const row of laid) {
      if (isTall(row)) drawTall(row);
      else {
        printer.need(row.height, drawTitles);
        drawRow(row);
      }
    }
  }
  printer.y += 14;
}
