import { drawCards, drawChart, drawDetails, drawFrames, type PrintCards, type PrintChart, type PrintDetails, type PrintFrames } from './blocks';
import { body, hairline, leading, margin, Printer, type PrintTools, quiet, small } from './printer';
import type { Sheets, Size } from './sheet';
import { drawTable, padding, type PrintTable } from './table';

export type Block =
  | { kind: 'heading'; text: string; detail?: string }
  | { kind: 'text'; text: string }
  /** Short facts next to each other, such as Time of day: Night. */
  | { kind: 'facts'; facts: [name: string, value: string][] }
  | PrintTable
  /** Boxes side by side, each with a title and some lines. An empty one leaves room to write. */
  | { kind: 'boxes'; boxes: { title: string; colour?: string; lines: string[] }[] }
  | PrintDetails
  | PrintFrames
  | PrintCards
  | PrintChart
  | { kind: 'new-page' };

/** Something to print that isn't the script, such as a packing list. */
export interface Paperwork {
  title: string;
  detail?: string;
  /** Along the bottom of every page, beside the page number. */
  footer: string;
  blocks: Block[];
}

const boxesAcross = 3;
const boxGap = 8;

function drawBoxes(printer: Printer, { boxes }: Extract<Block, { kind: 'boxes' }>): void {
  const width = (printer.room - boxGap * (boxesAcross - 1)) / boxesAcross;
  const titleHeight = 17;
  const lineHeight = body * leading;
  const least = 3;
  for (let start = 0; start < boxes.length; start += boxesAcross) {
    let across = boxes.slice(start, start + boxesAcross).map(({ title, colour, lines }) => ({
      title, colour, rows: lines.flatMap((line) => printer.wrap(line, width - padding * 2)),
    }));
    // Longer boxes carry on over the page.
    for (;;) {
      printer.need(titleHeight + least * lineHeight + padding * 2);
      const { y, sheet, bottom } = printer;
      const fits = Math.floor((bottom - y - titleHeight - padding * 2) / lineHeight);
      const shown = Math.min(fits, Math.max(least, ...across.map(({ rows }) => rows.length)));
      const height = titleHeight + shown * lineHeight + padding * 2;
      across.forEach(({ title, colour, rows }, index) => {
        const x = margin + index * (width + boxGap);
        sheet.boxes.push({ x, y, width, height, stroke: hairline });
        if (colour) sheet.boxes.push({ x, y, width, height: 3, fill: colour });
        const style = { size: small + 0.5, isBold: true, colour: '#444444' };
        printer.write(printer.shorten(title, width - padding * 2, style.size, true), x + padding, y + 6, style);
        printer.writeRows(rows.slice(0, shown), x + padding, y + titleHeight + padding);
      });
      printer.y += height + boxGap;
      if (!across.some(({ rows }) => rows.length > shown)) break;
      across = across.map((box) => ({ ...box, title: `${box.title} (continued)`, rows: box.rows.slice(shown) }));
    }
  }
  printer.y += 6;
}

function drawFacts(printer: Printer, { facts: all }: Extract<Block, { kind: 'facts' }>): void {
  const facts = all.filter(([, value]) => value);
  const across = facts.length === 5 ? 5 : 4;
  const width = printer.room / across;
  for (let start = 0; start < facts.length; start += across) {
    const laid = facts.slice(start, start + across).map(([name, value]) => [name, printer.wrap(value, width - 8)] as const);
    const height = small * leading + Math.max(...laid.map(([, rows]) => rows.length)) * body * leading + 7;
    printer.need(height);
    laid.forEach(([name, rows], index) => {
      const x = margin + index * width;
      printer.write(name, x, printer.y, { size: small, colour: quiet });
      printer.writeRows(rows, x, printer.y + small * leading);
    });
    printer.y += height;
  }
}

/** Words across the whole page. A heading stays with whatever comes after it. */
function drawWords(printer: Printer, block: Extract<Block, { kind: 'heading' | 'text' }>): void {
  const isBold = block.kind === 'heading';
  const size = isBold ? 13 : body;
  const rows = printer.wrap(block.text, printer.room, { size, isBold });
  if (isBold) printer.need(rows.length * size * leading + 60);
  for (const row of rows) {
    printer.need(size * leading);
    printer.write(row, margin, printer.y, { size, isBold });
    printer.y += size * leading;
  }
  if (isBold && block.detail) {
    printer.write(printer.shorten(block.detail, printer.room, body), margin, printer.y, { colour: quiet });
    printer.y += body * leading;
  }
  printer.y += isBold ? 6 : 8;
}

function drawBlock(printer: Printer, block: Block): void {
  switch (block.kind) {
    case 'heading':
    case 'text':
      return drawWords(printer, block);
    case 'facts':
      return drawFacts(printer, block);
    case 'table':
      return drawTable(printer, block);
    case 'boxes':
      return drawBoxes(printer, block);
    case 'details':
      return drawDetails(printer, block);
    case 'frames':
      return drawFrames(printer, block);
    case 'cards':
      return drawCards(printer, block);
    case 'chart':
      return drawChart(printer, block);
    case 'new-page':
      return printer.newPage();
  }
}

/** Lays paperwork out on pages. Everything's kept: whatever doesn't fit goes on to the next page. */
export function printPaperwork({ title, detail, footer, blocks }: Paperwork, paper: Size, tools: PrintTools): Sheets {
  const printer = new Printer(title, paper, tools);
  const titleStyle = { size: 18, isBold: true };
  for (const row of printer.wrap(title, printer.room, titleStyle)) {
    printer.write(row, margin, printer.y, titleStyle);
    printer.y += 18 * 1.25;
  }
  if (detail) {
    const style = { size: body + 0.5, colour: quiet };
    printer.y = printer.writeRows(printer.wrap(detail, printer.room, style), margin, printer.y, style);
  }
  printer.y += 10;
  for (const block of blocks) drawBlock(printer, block);
  return { paper, sheets: printer.finish(footer) };
}
