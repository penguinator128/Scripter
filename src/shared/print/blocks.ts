import { mix } from '../appearance';
import { body, hairline, ink, leading, margin, type Printer, quiet, small } from './printer';

// Bigger things to print: a page about somebody, a storyboard, and notes.

/** Everything about somebody or somewhere, with its name down the left side and a picture on the right. */
export interface PrintDetails {
  kind: 'details';
  pictures?: string[];
  rows: [name: string, value: string][];
}

const labelWidth = 104;
const picture = { width: 140, height: 170 };
const rowGap = 7;

export function drawDetails(printer: Printer, { pictures = [], rows }: PrintDetails): void {
  const [first, ...others] = pictures.filter((name) => printer.tools.sizeOf(name));
  const line = body * leading;
  /** The page with the first picture on it, and how far down that goes. Words keep out of its way. */
  let beside = { page: -1, bottom: 0, width: 0 };
  if (first) {
    printer.need(picture.height + rowGap);
    const shape = printer.tools.sizeOf(first)!;
    const width = Math.min(picture.width, (picture.height / shape.height) * shape.width);
    const size = printer.picture(first, margin + printer.room - width, printer.y, picture);
    beside = { page: printer.sheets.length, bottom: printer.y + size.height, width: size.width + 16 };
  }
  const isBeside = () => beside.page === printer.sheets.length && printer.y < beside.bottom;
  for (const [name, value] of rows) {
    if (!value.trim()) continue;
    printer.need(line * 2);
    const label = { size: small, colour: quiet };
    printer.writeRows(printer.wrap(name, labelWidth - 10, label), margin, printer.y + 0.8, label);
    let [row, rest] = ['', value.trim()];
    while (rest) {
      printer.need(line);
      // How wide the words can be changes once they're past the picture, so it's worked out as they go.
      [row, rest] = takeRow(printer, rest, printer.room - labelWidth - (isBeside() ? beside.width : 0));
      printer.write(row, margin + labelWidth, printer.y);
      printer.y += line;
    }
    printer.y += rowGap;
  }
  if (beside.page === printer.sheets.length) printer.y = Math.max(printer.y, beside.bottom + rowGap);
  drawPictures(printer, others);
  printer.y += 6;
}

/** The first row of some words, and whatever's left after it. */
function takeRow(printer: Printer, text: string, room: number): [row: string, rest: string] {
  const [, start = '', after = ''] = /^([^\n]*)\n?([^]*)$/.exec(text)!;
  const paragraph = start.replace(/\s+/g, ' ').trim();
  const [row = '', ...more] = printer.wrap(paragraph, room);
  // The rest of a word that had to be split has no space before it.
  return [row, more.length > 0 ? `${paragraph.slice(row.length).trimStart()}\n${after}` : after];
}

/** Any more pictures, in rows. */
function drawPictures(printer: Printer, pictures: string[]): void {
  const [gap, across] = [10, 3];
  const width = (printer.room - gap * (across - 1)) / across;
  for (let start = 0; start < pictures.length; start += across) {
    const row = pictures.slice(start, start + across);
    const height = Math.max(...row.map((name) => {
      const shape = printer.tools.sizeOf(name)!;
      return Math.min(picture.height, (width / shape.width) * shape.height);
    }));
    printer.need(height + gap);
    row.forEach((name, index) => printer.picture(name, margin + index * (width + gap), printer.y, { width, height }));
    printer.y += height + gap;
  }
}

/** A storyboard: a card for each shot, in rows. */
export interface PrintFrames {
  kind: 'frames';
  across: number;
  /** How wide a frame is for each part of its height. */
  shape: number;
  groups: { title: string; frames: PrintFrame[] }[];
}
export interface PrintFrame {
  /** Its number, and a colour for the bar beside that. */
  title: string;
  colour: string;
  picture: string;
  /** Next to the number, such as "WS · Low · Push in". */
  facts: string;
  /** Under the picture. The smaller ones are quieter. */
  words: { text: string; isSmall?: boolean }[];
}

export function drawFrames(printer: Printer, { across, shape, groups }: PrintFrames): void {
  const gap = 14;
  const titleHeight = 14;
  const width = (printer.room - gap * (across - 1)) / across;
  // A tall frame, such as a phone's, still leaves room for its words.
  const height = Math.min(width / shape, printer.wholePage * 0.55);
  const step = body * leading;
  const isShown = ({ picture }: PrintFrame) => picture !== '';
  for (const { title, frames } of groups) {
    let isFirst = true;
    for (let start = 0; start < frames.length; start += across) {
      let row = frames.slice(start, start + across).map((frame) => ({
        ...frame,
        isWhole: true,
        rows: frame.words.flatMap(({ text, isSmall }) =>
          printer.wrap(text, width, { size: isSmall ? small : body }).map((words) => ({ words, isSmall })),
        ),
      }));
      for (;;) {
        const top = titleHeight + (row.some(({ isWhole }) => isWhole) ? height + 4 : 0);
        const most = Math.max(...row.map(({ rows }) => rows.length));
        const heading = isFirst && title ? 24 : 0;
        // Cards aren't split across pages, unless one has more to say than a whole page would hold.
        const fits = Math.floor((printer.wholePage - heading - top) / step);
        printer.need(heading + top + Math.min(most, fits) * step);
        if (heading) {
          printer.write(printer.shorten(title, printer.room, 10.5, true), margin, printer.y + 2, { size: 10.5, isBold: true });
          printer.y += 18;
          printer.rule(printer.y);
          printer.y += 6;
          isFirst = false;
        }
        const { y, sheet } = printer;
        const shown = Math.min(most, Math.floor((printer.bottom - y - top) / step));
        row.forEach((frame, index) => {
          const x = margin + index * (width + gap);
          sheet.boxes.push({ x, y: y + 1, width: 3, height: 9, fill: frame.colour });
          const isBold = true;
          printer.write(frame.title, x + 7, y, { isBold });
          const left = x + 7 + printer.widthOf(frame.title, { isBold }) + 7;
          printer.write(printer.shorten(frame.facts, x + width - left, small + 0.5), left, y + 0.8, { size: small + 0.5, colour: quiet });
          if (frame.isWhole) {
            sheet.boxes.push({ x, y: y + titleHeight, width, height, fill: isShown(frame) ? '#f1f1f1' : '#fafafa', stroke: isShown(frame) ? '#8b8e94' : hairline });
            printer.picture(frame.picture, x, y + titleHeight, { width, height }, true);
          }
          frame.rows.slice(0, shown).forEach(({ words, isSmall }, line) =>
            printer.write(words, x, y + top + line * step, isSmall ? { size: small, colour: quiet } : {}),
          );
        });
        printer.y += top + Math.min(shown, most) * step + 14;
        if (most <= shown) break;
        row = row.map((frame) => ({
          ...frame, isWhole: false, facts: frame.rows.length > shown ? 'continued' : '', rows: frame.rows.slice(shown),
        })).filter(({ rows }) => rows.length > 0);
      }
    }
    printer.y += 4;
  }
}

/** Notes, in full, each on its own colour. */
export interface PrintCards {
  kind: 'cards';
  cards: PrintCard[];
}
export interface PrintCard {
  /** The same as the number beside the script, if there is one. */
  number?: string;
  title?: string;
  /** Its paper, and the line round that. Without them it's plain. */
  colour?: { paper: string; line: string };
  /** What it's written in. */
  ink?: string;
  text: string;
  /** Smaller and quieter, below the rest. */
  under?: string[];
}

export function drawCards(printer: Printer, { cards }: PrintCards): void {
  const inset = 8;
  const size = body + 0.5;
  const [step, smallStep] = [size * leading, (small + 0.5) * leading];
  const numbers = cards.some(({ number }) => number) ? 26 : 0;
  const x = margin + numbers;
  const width = printer.room - numbers;
  for (const { number = '', title = '', colour, ink: pen = ink, text, under = [] } of cards) {
    const rowsOf = (words: string, style: { isBold?: boolean; isSmall?: boolean }) =>
      words.trim() ? printer.wrap(words.trim(), width - inset * 2, { size: style.isSmall ? small + 0.5 : size, isBold: style.isBold }).map((row) => ({ row, ...style })) : [];
    let rows = [...rowsOf(title, { isBold: true }), ...rowsOf(text, {}), ...under.flatMap((one) => rowsOf(one, { isSmall: true }))];
    const heightOf = (some: typeof rows) => some.reduce((total, { isSmall }) => total + (isSmall ? smallStep : step), inset * 1.5);
    let isStart = true;
    do {
      // It only carries on over the page if a whole one wouldn't hold it.
      printer.need(Math.min(heightOf(rows), printer.wholePage));
      let count = rows.length;
      while (count > 1 && printer.y + heightOf(rows.slice(0, count)) > printer.bottom + 0.1) count--;
      const here = rows.slice(0, count);
      const height = Math.max(heightOf(here), inset * 2);
      printer.sheet.boxes.push({ x, y: printer.y, width, height, fill: colour?.paper ?? '#f7f7f7', stroke: colour?.line ?? hairline, line: 0.5 });
      printer.write(isStart ? number : '', margin, printer.y + inset * 0.6, { size, isBold: true });
      let top = printer.y + inset * 0.7;
      for (const { row, isBold, isSmall } of here) {
        printer.write(row, x + inset, top, isSmall ? { size: small + 0.5, colour: '#55565b' } : { size, isBold, colour: pen });
        top += isSmall ? smallStep : step;
      }
      printer.y += height + 6;
      rows = rows.slice(count);
      isStart = false;
    } while (rows.length > 0);
  }
  printer.y += 6;
}

/** Things in a row by how long they are, such as your story's acts. */
export interface PrintChart {
  kind: 'chart';
  /** How long all of it is, in the same measure as the bars. */
  end: number;
  rows: PrintBars[];
}
export interface PrintBars {
  name: string;
  /** For showing where something is, without any words. */
  isThin?: boolean;
  bars: { from: number; to: number; text: string; colour: string; isOutline?: boolean }[];
}

export function drawChart(printer: Printer, { end, rows }: PrintChart): void {
  if (end <= 0) return;
  const nameWidth = Math.min(96, Math.max(...rows.map(({ name }) => printer.widthOf(name, { size: small }))) + 10);
  const [left, width] = [margin + nameWidth, printer.room - nameWidth];
  const heightOf = ({ isThin }: PrintBars) => (isThin ? 9 : 20);
  printer.need(rows.reduce((total, row) => total + heightOf(row) + 3, 14));
  for (const row of rows) {
    const height = heightOf(row);
    printer.write(printer.shorten(row.name, nameWidth - 8, small), margin, printer.y + (height - small * leading) / 2, { size: small, colour: quiet });
    if (row.isThin) printer.rule(printer.y + height / 2 - 0.3, left, width);
    for (const { from, to, text, colour, isOutline } of row.bars) {
      const box = { x: left + (from / end) * width, y: printer.y, width: Math.max(1.5, ((to - from) / end) * width - 1), height };
      if (row.isThin) printer.sheet.boxes.push({ ...box, y: box.y + 2.5, height: 4, fill: colour });
      else {
        printer.sheet.boxes.push({ ...box, fill: isOutline ? '#ffffff' : mix(colour, '#ffffff', 0.3), stroke: colour, line: 0.6 });
        const [first] = printer.wrap(text, box.width - 6, { size: small });
        const words = first === text ? text : printer.shorten(text, box.width - 6, small);
        // A bar that's too short for even a few letters stays empty.
        if (words.length > 3 || words === text) printer.write(words, box.x + 3, box.y + 5, { size: small });
      }
    }
    printer.y += height + 3;
  }
  printer.y += 12;
}
