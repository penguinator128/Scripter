import type { Node } from 'prosemirror-model';
import { characterName, eachLine, listScenes, type Scene } from './scenes';
import { layOut, margins, papers, type PaperSize, rowHeight, type Span } from './layout';
import { lineOf, schema, settingsOf, textOf, type TitlePage } from './schema';
import { columns, wrap } from './wrap';

/** How wide every Courier Prime character is at 12 point, in points. */
export const characterWidth = (12 * 1228) / 2048;
/** From the top of a row down to the line the letters sit on. */
export const baseline = 8.64;
const headerY = 36;
const footerFromBottom = 36;

/** Some text at an exact place on the paper, in points from the top left. */
export interface PlacedText {
  x: number;
  y: number;
  spans: Span[];
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One finished page. The preview and the PDF both draw these, so they can't differ. */
export interface Sheet {
  texts: PlacedText[];
  boxes: Box[];
}

export const boxLine = 0.75;
/** How far inside its first and last row a box is drawn. */
const boxInset = 0.35 * rowHeight;

export const textsOn = (sheets: Sheet[]): string =>
  sheets.flatMap(({ texts }) => texts.flatMap(({ spans }) => spans.map(({ text }) => text))).join('');

export interface ExportOptions {
  titlePage: boolean;
  /** Null for the whole script. */
  sceneIds: string[] | null;
}

export interface Sheets {
  paper: PaperSize;
  sheets: Sheet[];
}

export function makeSheets(doc: Node, options: ExportOptions): Sheets {
  const settings = settingsOf(doc);
  const paper = papers[settings.paper];
  const sheets: Sheet[] = [];
  if (options.titlePage) sheets.push(titleSheet(settings.titlePage, paper));

  // Chosen scenes keep the numbers they have in the full script.
  const numbers = new Map(listScenes(doc).map(({ id, number }) => [id, number]));
  const layout = layOut(options.sceneIds ? onlyScenes(doc, options.sceneIds) : doc, { numbers });
  const right = paper.width - margins.right;
  const plain = (text: string): Span[] => [{ text, bold: false, italic: false, underline: false }];

  for (let page = 1; page <= layout.pageCount; page++) {
    const sheet: Sheet = { texts: [], boxes: [] };
    for (const { y, column, spans, sceneNumber, box } of layout.rowsOn(page)) {
      if (box) {
        sheet.boxes.push({
          x: margins.left,
          y: margins.top + y * rowHeight + boxInset,
          width: paper.columns * characterWidth,
          height: box * rowHeight - boxInset * 2,
        });
        continue;
      }
      const top = margins.top + y * rowHeight + baseline;
      sheet.texts.push({ x: margins.left + column * characterWidth, y: top, spans });
      if (sceneNumber) {
        sheet.texts.push({ x: margins.left / 2, y: top, spans: plain(sceneNumber) });
        sheet.texts.push({ x: right + 18, y: top, spans: plain(sceneNumber) });
      }
    }
    const pageNumber = page > 1 ? `${layout.labels[page - 1]}.` : '';
    const room = Math.floor((right - margins.left) / characterWidth);
    const add = (text: string, x: number, y: number) => {
      if (text) sheet.texts.push({ x, y: y + baseline, spans: plain(text) });
    };
    add(shorten(settings.header, room - 6), margins.left, headerY);
    add(pageNumber, right - pageNumber.length * characterWidth, headerY);
    add(shorten(settings.footer, room), margins.left, paper.height - footerFromBottom - rowHeight);
    sheets.push(sheet);
  }
  return { paper, sheets };
}

const shorten = (text: string, room: number) =>
  columns(text) > room ? `${[...text].slice(0, room - 1).join('')}…` : text;

function onlyScenes(doc: Node, ids: string[]): Node {
  const wanted = new Set(ids);
  const nodes: Node[] = [];
  for (const scene of listScenes(doc)) {
    if (!wanted.has(scene.id)) continue;
    doc.slice(scene.from, scene.to).content.forEach((node) => void nodes.push(node));
  }
  return schema.nodes.doc.create(doc.attrs, nodes.length > 0 ? nodes : [schema.nodes.line.create()]);
}

export function scenesWith(doc: Node, name: string): Scene[] {
  return listScenes(doc).filter(({ characters }) => characters.includes(name));
}

export function charactersIn(doc: Node): string[] {
  const names = new Set<string>();
  eachLine(doc, (line) => {
    if (lineOf(line).type === 'character') names.add(characterName(textOf(line)));
  });
  names.delete('');
  return [...names].sort((a, b) => a.localeCompare(b));
}

export function hasTitlePage(titlePage: TitlePage): boolean {
  return Object.values(titlePage).some((text: string) => text.trim());
}

/** Title in the middle, a third of the way down. Contact details and date at the bottom. */
export function titleSheet(titlePage: TitlePage, paper: PaperSize): Sheet {
  const sheet: Sheet = { texts: [], boxes: [] };
  const middle = paper.width / 2;
  const lines = (text: string, width: number) =>
    text
      .trim()
      .split('\n')
      .flatMap((line) => {
        const starts = wrap(line, width);
        return starts.map((start, index) => line.slice(start, starts[index + 1]).trimEnd());
      });

  let row = Math.round(paper.rows / 3) - 4;
  const place = (text: string, x: number, atRow: number, bold = false) =>
    sheet.texts.push({
      x,
      y: margins.top + atRow * rowHeight + baseline,
      spans: [{ text, bold, italic: false, underline: false }],
    });
  const centre = (text: string, gap: number, bold = false) => {
    if (!text.trim()) return;
    for (const line of lines(text, 45)) {
      place(line, middle - (columns(line) * characterWidth) / 2, row, bold);
      row++;
    }
    row += gap;
  };
  centre(titlePage.title, 3, true);
  centre(titlePage.credit, 1);
  centre(titlePage.author, 3);
  centre(titlePage.source, 0);

  const left = titlePage.contact.trim() ? lines(titlePage.contact, 32) : [];
  const right = titlePage.date.trim() ? lines(titlePage.date, 20) : [];
  left.forEach((line, index) => {
    place(line, margins.left, Math.max(row + 1, paper.rows - left.length) + index);
  });
  right.forEach((line, index) => {
    const x = paper.width - margins.right - columns(line) * characterWidth;
    place(line, x, Math.max(row + 1, paper.rows - right.length) + index);
  });
  return sheet;
}
