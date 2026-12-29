import type { Box } from '../board/routes';
import type { Point } from '../film/people';
import { characterWidth, type Span } from '../script/layout';
import { paperColours } from '../script/paper-colours';
import type { RevisionColour } from '../script/schema';
import { columns } from '../script/wrap';

// Finished pages. The preview and the PDF both draw these, so what you see is what you get.

export interface Size {
  width: number;
  height: number;
}

/** Some text at an exact place on the paper, in points from the top left. */
export interface PlacedText extends Point {
  spans: Span[];
  /** In points. Usually 12. */
  size?: number;
  /** Everything from the script is in Courier Prime. Lists and tables are easier to read in Inter. */
  font?: 'sans';
  /** Black unless it says so. */
  colour?: string;
}

/** An outline, unless it's filled with a colour. */
export interface PlacedBox extends Box {
  fill?: string;
  stroke?: string;
  /** How thick its outline is. */
  line?: number;
}

export interface PlacedPicture extends Box {
  /** The picture's name. */
  data: string;
  /** Only the part of it in here shows. */
  within?: Box;
}

/** Any other shape, such as an arrow or a letter, written the way an SVG does. */
export interface PlacedPath {
  d: string;
  /** Where its own top left corner goes, and how much bigger than itself it's drawn. */
  x?: number;
  y?: number;
  scale?: number;
  fill?: string;
  stroke?: string;
  line?: number;
  opacity?: number;
  /** How long each dash is, and each gap. */
  dashes?: [number, number];
  /** Only the part of it in here shows. */
  within?: Box;
}

/** One finished page. Everything's drawn in this order, so the words are always on top. */
export interface Sheet {
  /** How big it is, when it isn't the same as the others. */
  size?: Size;
  /** The colour of the paper, for a page with revisions on it. */
  colour?: RevisionColour;
  boxes: PlacedBox[];
  paths: PlacedPath[];
  images: PlacedPicture[];
  /** What it's a page of, which decides whether it has the watermark. Nothing here is a list, or anything else. */
  from?: 'script' | 'title page';
  texts: PlacedText[];
}

export interface Sheets {
  /** How big each page is, unless it says otherwise. */
  paper: Size;
  sheets: Sheet[];
}

export const boxLine = 0.75;

export const blankSheet = (size?: Size): Sheet => ({ ...(size && { size }), boxes: [], paths: [], images: [], texts: [] });

export const plainSpan = (text: string, bold = false): Span => ({ text, bold, italic: false, underline: false });

/** How wide some words from the script are. Every letter in Courier Prime is as wide as the next. */
export const typedWidth = (text: string, size = 12): number => columns(text) * characterWidth * (size / 12);

export const textsOn = (sheets: Sheet[]): string =>
  sheets.flatMap(({ texts }) => texts.flatMap(({ spans }) => spans.map(({ text }) => text))).join('');

/** Adds everything on one page to another, smaller and wherever it's put. */
export function drawInside(sheet: Sheet, page: Sheet, { x, y }: Point, scale: number, { width, height }: Size): void {
  const place = <T extends Box>(box: T): T => ({
    ...box, x: x + box.x * scale, y: y + box.y * scale, width: box.width * scale, height: box.height * scale,
  });
  const placeInside = <T extends { within?: Box }>(one: T): T => (one.within ? { ...one, within: place(one.within) } : one);
  if (page.colour) sheet.boxes.push({ x, y, width: width * scale, height: height * scale, fill: paperColours[page.colour] });
  sheet.boxes.push(...page.boxes.map((box) => ({ ...place(box), line: (box.line ?? boxLine) * scale })));
  sheet.paths.push(
    ...page.paths.map((path) => ({
      ...placeInside(path), x: x + (path.x ?? 0) * scale, y: y + (path.y ?? 0) * scale, scale: (path.scale ?? 1) * scale,
    })),
  );
  sheet.images.push(...page.images.map((picture) => placeInside(place(picture))));
  sheet.texts.push(...page.texts.map((text) => ({ ...text, x: x + text.x * scale, y: y + text.y * scale, size: (text.size ?? 12) * scale })));
}

/** Several things to print, one after another. Each keeps the paper it was made for. */
export const joinSheets = (all: Sheets[], paper: Size): Sheets => ({
  paper,
  sheets: all.flatMap((one) => (one.paper === paper ? one.sheets : one.sheets.map((sheet) => ({ ...sheet, size: sheet.size ?? one.paper })))),
});
