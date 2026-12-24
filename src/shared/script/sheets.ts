import type { Node } from 'prosemirror-model';
import { characterName, eachLine, listScenes, type Scene } from './scenes';
import { baseline, characterWidth, layOut, margins, papers, type PaperSize, rowHeight, type Span } from './layout';
import { capitals } from './elements';
import { lineOf, type RevisionColour, schema, settingsOf, textOf } from './schema';
import { artOf, creditLinesOf, type TitlePage } from './title-page';
import { placeTones, tickSize, toneColour, toneSize, writeTonesOut } from './tones';
import { columns, wrap } from './wrap';

const headerY = 36;
const footerFromBottom = 36;
const footerSize = 9;

/** Some text at an exact place on the paper, in points from the top left. */
export interface PlacedText {
  x: number;
  y: number;
  spans: Span[];
  /** In points. Usually 12. */
  size?: number;
  /** Everything from the script is in Courier Prime. Lists and tables are easier to read in Inter. */
  font?: 'sans';
  /** Black unless it says so. */
  colour?: string;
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
  /** An outline, unless it's filled with a colour. */
  boxes: (Box & { fill?: string; stroke?: string })[];
  images: (Box & { data: string })[];
  watermark?: Watermark;
  /** The colour of the paper, for a page with revisions on it. */
  colour?: RevisionColour;
}

/** Large, pale words across the middle of a page, behind everything else. */
export interface Watermark {
  text: string;
  size: number;
  /** How far it turns up to the right, in degrees. */
  angle: number;
}

export const watermarkOpacity = 0.13;

function watermarkFor(text: string, paper: PaperSize): Watermark | undefined {
  const words = text.trim();
  if (!words) return undefined;
  const angle = (Math.atan2(paper.height, paper.width) * 180) / Math.PI;
  const room = Math.hypot(paper.width, paper.height) * 0.72;
  const size = Math.min(130, (room / columns(words)) * (12 / characterWidth));
  return { text: words, size, angle };
}

export const boxLine = 0.75;
/** How far inside its first and last row a box is drawn. */
const boxInset = 0.35 * rowHeight;

export const textsOn = (sheets: Sheet[]): string =>
  sheets
    .flatMap(({ texts, watermark }) => [
      watermark?.text ?? '',
      ...texts.flatMap(({ spans }) => spans.map(({ text }) => text)),
    ])
    .join('');

export interface ExportOptions {
  titlePage: boolean;
  /** Null for the whole script. */
  sceneIds: string[] | null;
  /** How tone notes are printed. Tiny ones never move a page break, and ordinary lines can. */
  tones?: ToneStyle;
}

export const toneStyles = { tiny: 'Tiny and grey', lines: 'As parentheticals', none: 'Left out' } as const;
export type ToneStyle = keyof typeof toneStyles;

export interface Sheets {
  paper: PaperSize;
  sheets: Sheet[];
}

export function makeSheets(script: Node, options: ExportOptions): Sheets {
  const { tones = 'tiny' } = options;
  const doc = tones === 'lines' ? writeTonesOut(script) : script;
  const settings = settingsOf(doc);
  const paper = papers[settings.paper];
  const sheets: Sheet[] = [];
  if (options.titlePage) sheets.push(titleSheet(settings.titlePage, paper));

  // Chosen scenes keep the numbers they have in the full script.
  const numbers = new Map(listScenes(doc).map(({ id, number }) => [id, number]));
  const printed = options.sceneIds ? onlyScenes(doc, options.sceneIds) : doc;
  const layout = layOut(printed, { numbers });
  const notes = tones === 'tiny' ? placeTones(printed, layout) : [];
  const right = paper.width - margins.right;
  const plain = (text: string): Span[] => [{ text, bold: false, italic: false, underline: false }];

  const watermark = watermarkFor(settings.watermark, paper);

  for (let page = 1; page <= layout.pageCount; page++) {
    const sheet: Sheet = { texts: [], boxes: [], images: [], watermark };
    let newest = -1;
    for (const { y, column, spans, sceneNumber, box, revision } of layout.rowsOn(page)) {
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
      const index = settings.revisions.findIndex(({ id }) => id === revision);
      if (index >= 0) sheet.texts.push({ x: right + 6, y: top, spans: plain('*') });
      newest = Math.max(newest, index);
      if (sceneNumber) {
        sheet.texts.push({ x: margins.left / 2, y: top, spans: plain(sceneNumber) });
        sheet.texts.push({ x: right + 18, y: top, spans: plain(sceneNumber) });
      }
    }
    for (const { page: on, rows, tick } of notes) {
      if (on !== page) continue;
      for (const { text, x, y } of rows) sheet.texts.push({ x, y, spans: plain(text), size: toneSize, colour: toneColour });
      if (tick) sheet.boxes.push({ ...tick, ...tickSize, fill: toneColour });
    }
    const pageNumber = page > 1 ? `${layout.labels[page - 1]}.` : '';
    const room = Math.floor((right - margins.left) / characterWidth);
    const add = (text: string, x: number, y: number, size?: number) => {
      if (text) sheet.texts.push({ x, y: y + baseline, spans: plain(text), size });
    };
    const revision = settings.revisions[newest];
    if (revision && settings.colourPages) sheet.colour = revision.colour;
    const revisionText = revision ? [revision.name, revision.date].filter(Boolean).join(' ') : '';
    const header = [settings.header.trim(), revisionText].filter(Boolean).join('   ');
    add(shorten(header, room - 6), margins.left, headerY);
    add(pageNumber, right - pageNumber.length * characterWidth, headerY);
    add(
      shorten(settings.footer, Math.floor((room * 12) / footerSize)),
      margins.left,
      paper.height - footerFromBottom - rowHeight,
      footerSize,
    );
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

/** Title a third of the way down, with the credits under it. Everything else is at the bottom. */
export function titleSheet(titlePage: TitlePage, paper: PaperSize): Sheet {
  const sheet: Sheet = { texts: [], boxes: [], images: [] };
  const middle = paper.width / 2;
  const lines = (text: string, width: number) =>
    text.trim()
      ? text
          .trim()
          .split('\n')
          .flatMap((line) => {
            const starts = wrap(line, width);
            return starts.map((start, index) => line.slice(start, starts[index + 1]).trimEnd());
          })
      : [];
  const place = (text: string, x: number, row: number) =>
    sheet.texts.push({
      x,
      y: margins.top + row * rowHeight + baseline,
      spans: [{ text, bold: false, italic: false, underline: false }],
    });
  const centred = (text: string) => middle - (columns(text) * characterWidth) / 2;

  let row = Math.round((paper.height / 3 - margins.top) / rowHeight);
  const centre = (text: string, gap: number) => {
    const rows = lines(text, 50);
    for (const line of rows) place(line, centred(line), row++);
    if (rows.length > 0) row += gap;
  };
  const art = artOf(titlePage);
  if (art) {
    const y = Math.max(margins.top, paper.height / 3 - art.height / 2);
    sheet.images.push({ ...art, x: middle - art.width / 2, y });
    row = Math.ceil((y + art.height - margins.top) / rowHeight) + 3;
  } else centre(capitals(titlePage.title), 3);
  for (const { text } of creditLinesOf(titlePage)) centre(text, 1);
  if (titlePage.source.trim()) {
    row++;
    centre(titlePage.source, 1);
  }

  const left = lines(titlePage.contact, 30);
  const right = lines(titlePage.date, 24);
  const below = [
    ...lines(titlePage.draftNote, 50),
    ...(titlePage.draftNote.trim() && titlePage.copyright.trim() ? [''] : []),
    ...lines(titlePage.copyright, 50),
  ];
  // The middle block sits level with the corners, and moves up if it would touch them.
  const reach = (rows: string[], fromEnd: number) => columns(rows[rows.length - 1 - fromEnd] ?? '');
  const total = (paper.width - margins.left - margins.right) / characterWidth;
  const centreColumn = (middle - margins.left) / characterWidth;
  const touches = below.some((_line, index) => {
    const fromEnd = below.length - 1 - index;
    const half = reach(below, fromEnd) / 2;
    if (half === 0) return false;
    const [leftWidth, rightWidth] = [reach(left, fromEnd), reach(right, fromEnd)];
    return (
      (leftWidth > 0 && leftWidth + 2 > centreColumn - half) ||
      (rightWidth > 0 && total - rightWidth - 2 < centreColumn + half)
    );
  });
  const corner = Math.max(left.length, right.length);
  const lift = touches ? corner + 1 : 0;
  // A very full page keeps going down instead of printing one thing over another.
  const bottom = Math.max(paper.rows, row + 1 + below.length + lift, row + 1 + corner);
  left.forEach((line, index) => place(line, margins.left, bottom - left.length + index));
  right.forEach((line, index) => {
    const x = paper.width - margins.right - columns(line) * characterWidth;
    place(line, x, bottom - right.length + index);
  });
  below.forEach((line, index) => {
    if (line) place(line, centred(line), bottom - lift - below.length + index);
  });
  return sheet;
}
