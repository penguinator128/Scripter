import { blankSheet, plainSpan, type Sheet, type Size } from './sheet';

// Writes on pages one after another, for everything that's printed apart from the script itself.

/** How wide some words are at 1 point, in the font that paperwork is printed in. */
export type Measure = (text: string, isBold?: boolean) => number;

export interface PrintTools {
  measure: Measure;
  /** A picture's shape, or null if it isn't there. */
  sizeOf: (picture: string) => Size | null;
}

export const margin = 40;
export const ink = '#141414';
export const quiet = '#666666';
export const hairline = '#d4d4d4';
export const body = 9;
export const small = 7.5;
/** From one row of words to the next, compared with their size. */
export const leading = 1.38;
/** From the top of a row down to the line the letters sit on. */
const drop = 1.02;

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

interface Style {
  size?: number;
  isBold?: boolean;
  colour?: string;
}

export class Printer {
  readonly sheets: Sheet[] = [];
  /** How wide everything on a page can be. */
  readonly room: number;
  /** Nothing goes lower than this. The footer's under it. */
  readonly bottom: number;
  /** The page that's being written on, and how far down it is so far. */
  sheet!: Sheet;
  y = 0;

  constructor(
    /** Goes at the top of every page after the first. */
    readonly title: string,
    readonly paper: Size,
    readonly tools: PrintTools,
  ) {
    this.room = paper.width - margin * 2;
    this.bottom = paper.height - margin - 14;
    this.newPage();
  }

  newPage(): void {
    this.sheet = blankSheet();
    this.sheets.push(this.sheet);
    this.y = margin;
    if (this.sheets.length === 1) return;
    this.write(this.shorten(this.title, this.room, small), margin, this.y, { size: small, colour: quiet });
    this.y += 12;
    this.rule(this.y);
    this.y += 10;
  }

  /** Goes to the next page if this much doesn't fit. A new page always has room for something. */
  need(height: number, onNewPage?: () => void): void {
    if (this.y + height <= this.bottom) return;
    this.newPage();
    onNewPage?.();
  }

  /** How much fits on a page that's only just been started. */
  get wholePage(): number {
    return this.bottom - margin - 22;
  }

  write(text: string, x: number, top: number, { size = body, isBold = false, colour = ink }: Style = {}): void {
    if (text) this.sheet.texts.push({ x, y: top + size * drop, spans: [plainSpan(text, isBold)], size, font: 'sans', colour });
  }

  /** Writes some rows under each other, and gives back how far down that goes. */
  writeRows(rows: string[], x: number, top: number, style: Style = {}): number {
    const step = (style.size ?? body) * leading;
    rows.forEach((row, index) => this.write(row, x, top + index * step, style));
    return top + rows.length * step;
  }

  rule(top: number, x = margin, width = this.room, colour = hairline): void {
    this.sheet.boxes.push({ x, y: top, width, height: 0.6, fill: colour });
  }

  widthOf(text: string, { size = body, isBold = false }: Style = {}): number {
    return this.tools.measure(text, isBold) * size;
  }

  wrap(text: string, room: number, { size = body, isBold = false }: Style = {}): string[] {
    return wrapText(text, room, size, this.tools.measure, isBold);
  }

  /** Cuts something short so it fits on one row. It's only for titles, never for anything you wrote that isn't printed in full too. */
  shorten(text: string, room: number, size: number, isBold = false): string {
    if (this.widthOf(text, { size, isBold }) <= room) return text;
    let short = text;
    while (short && this.widthOf(`${short}…`, { size, isBold }) > room) short = short.slice(0, -1);
    return `${short.trimEnd()}…`;
  }

  /** Draws a picture as big as it'll go in a space, without changing its shape. Gives back its size. */
  picture(name: string, x: number, y: number, space: Size, isCentred = false): Size {
    const shape = name ? this.tools.sizeOf(name) : null;
    if (!shape) return { width: 0, height: 0 };
    const scale = Math.min(space.width / shape.width, space.height / shape.height);
    const size = { width: shape.width * scale, height: shape.height * scale };
    const [left, top] = isCentred ? [(space.width - size.width) / 2, (space.height - size.height) / 2] : [0, 0];
    this.sheet.images.push({ x: x + left, y: y + top, ...size, data: name });
    return size;
  }

  /** Puts a line along the bottom of every page, beside its number. */
  finish(footer: string): Sheet[] {
    this.sheets.forEach((sheet, index) => {
      this.sheet = sheet;
      const pageNumber = `${index + 1} of ${this.sheets.length}`;
      const top = this.paper.height - margin - 4;
      this.write(this.shorten(footer, this.room - 80, small), margin, top, { size: small, colour: quiet });
      this.write(pageNumber, this.paper.width - margin - this.widthOf(pageNumber, { size: small }), top, { size: small, colour: quiet });
    });
    return this.sheets;
  }
}
