import fontkit from '@pdf-lib/fontkit';
import {
  clip, concatTransformationMatrix, drawObject, drawSvgPath, endPath, LineJoinStyle, PDFDocument, type PDFFont, type PDFImage, type PDFOperator,
  type PDFRef, popGraphicsState, pushGraphicsState, rectangle, rgb, setGraphicsState, setLineJoin,
} from 'pdf-lib';
import type { Box } from '../../shared/board/routes';
import { boxLine, type PlacedPath, type Sheets, type Size, typedWidth } from '../../shared/print/sheet';
import { paperColours } from '../../shared/script/paper-colours';
import type { Span } from '../../shared/script/layout';
import { goesOn, placeMark, type PlacedMark, type Stamp } from '../../shared/script/watermark';
import { evenOut } from './even-font';

export type FontStyle = 'regular' | 'bold' | 'italic' | 'boldItalic' | 'sans' | 'sansBold';
export type FontFiles = Record<FontStyle, Uint8Array>;

export interface PdfDetails {
  title: string;
  author: string;
  app: string;
}

const styleOf = ({ bold, italic }: Span, font?: 'sans'): FontStyle => {
  if (font === 'sans') return bold ? 'sansBold' : 'sans';
  return bold ? (italic ? 'boldItalic' : 'bold') : italic ? 'italic' : 'regular';
};

function colourOf(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16);
  return rgb((value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
}

export const makePdf = async (
  sheets: Sheets,
  details: PdfDetails,
  files: FontFiles,
  readPicture?: (name: string) => Uint8Array | null,
  stamp: Stamp | null = null,
): Promise<Uint8Array> => (await makePdfs(sheets, details, files, readPicture, [stamp]))[0]!;

/** Makes a PDF for each watermark. They're the same in every other way, so everything else is only drawn once. */
export async function makePdfs(
  { paper, sheets }: Sheets,
  details: PdfDetails,
  files: FontFiles,
  /** Finds a picture by its name. */
  readPicture: (name: string) => Uint8Array | null = () => null,
  stamps: (Stamp | null)[] = [null],
): Promise<Uint8Array[]> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(details.title);
  if (details.author) pdf.setAuthor(details.author);
  pdf.setCreator(details.app);
  pdf.setProducer(details.app);

  // Only the styles that are used go into the file, which keeps it small.
  const fonts = new Map<FontStyle, PDFFont>();
  const styles = new Set(sheets.flatMap(({ texts }) => texts.flatMap(({ spans, font }) => spans.map((span) => styleOf(span, font)))));
  for (const style of styles) {
    const options = { subset: true, features: { liga: false, kern: false, calt: false } };
    fonts.set(style, await pdf.embedFont(evenOut(files[style]), options));
  }

  // A picture that's used more than once only goes in once.
  const pictures = new Map<string, PDFImage | null>();
  const embed = async (name: string): Promise<PDFImage | null> => {
    const known = pictures.get(name);
    if (known !== undefined) return known;
    const bytes = readPicture(name);
    const isPng = bytes?.[0] === 0x89 && bytes[1] === 0x50;
    const picture = bytes && (await (isPng ? pdf.embedPng(bytes) : pdf.embedJpg(bytes)));
    pictures.set(name, picture);
    return picture;
  };

  const { context } = pdf;
  /** Something that's drawn once in the file, however many times it's used. */
  const formOf = (box: number[], operators: PDFOperator[], objects: Record<string, PDFRef>, group?: { Type: 'Group'; S: 'Transparency' }) =>
    context.formXObject(operators, { BBox: box, Resources: { XObject: objects }, ...(group && { Group: group }) });
  const at = (matrix: Matrix, name: string) => [pushGraphicsState(), concatTransformationMatrix(...matrix), drawObject(name), popGraphicsState()];

  /** Draws a watermark into its place in the file, instead of any that was there before. */
  const draw = async (stamp: Stamp | null, { size, one, all, look }: Marked) => {
    const { mark, angle, scale, spots, opacity } = stamp ? placeMark(stamp, size) : noMark;
    const { width, height, paths, logo } = mark;
    const picture = logo && (await embed(logo.data));
    // Its middle is where everything in it is measured from.
    const box = [-width / 2 - 1, -height / 2 - 1, width / 2 + 1, height / 2 + 1];
    const operators = paths.flatMap((path) => pathOperators(path, 0));
    if (picture) operators.push(...at([logo.width, 0, 0, logo.height, logo.x, -logo.y - logo.height], 'Logo'));
    context.assign(one, formOf(box, operators, picture ? { Logo: picture.ref } : {}));

    const turn = (angle * Math.PI) / 180;
    const [cos, sin] = [Math.cos(turn) * scale, Math.sin(turn) * scale];
    const everyOne = spots.flatMap(({ x, y }) => at([cos, sin, -sin, cos, x, size.height - y], 'Mark'));
    // It all fades together, so letters that touch aren't darker where they do.
    context.assign(all, formOf([0, 0, size.width, size.height], everyOne, { Mark: one }, { Type: 'Group', S: 'Transparency' }));
    context.assign(look, context.obj({ Type: 'ExtGState', ca: opacity, CA: opacity }));
  };

  // Pages of the same size share a watermark.
  const marked = new Map<string, Marked>();

  for (const sheet of sheets) {
    const size = sheet.size ?? paper;
    const { width: right, height: top } = size;
    const page = pdf.addPage([right, top]);
    if (sheet.colour && sheet.colour !== 'white') {
      page.drawRectangle({ x: 0, y: 0, width: right, height: top, color: colourOf(paperColours[sheet.colour]) });
    }
    for (const { x, y, width, height, fill, stroke, line = boxLine } of sheet.boxes) {
      page.drawRectangle({
        x, y: top - y - height, width, height,
        ...(fill && { color: colourOf(fill) }),
        ...((stroke || !fill) && { borderWidth: line, borderColor: colourOf(stroke ?? '#000000') }),
      });
    }
    for (const path of sheet.paths) {
      const { opacity = 1 } = path;
      const look = opacity < 1 ? page.node.newExtGState('Pale', context.obj({ Type: 'ExtGState', ca: opacity, CA: opacity })) : null;
      page.pushOperators(
        pushGraphicsState(), ...onlyIn(path.within, top), ...(look ? [setGraphicsState(look)] : []), ...pathOperators(path, top), popGraphicsState(),
      );
    }
    for (const { x, y, width, height, data, within } of sheet.images) {
      const picture = await embed(data);
      if (!picture) continue;
      page.pushOperators(pushGraphicsState(), ...onlyIn(within, top));
      page.drawImage(picture, { x, y: top - y - height, width, height });
      page.pushOperators(popGraphicsState());
    }
    if (stamps.some((stamp) => stamp && goesOn(stamp.design, sheet))) {
      const key = `${right} ${top}`;
      const mark = marked.get(key) ?? { size, one: context.nextRef(), all: context.nextRef(), look: context.nextRef() };
      marked.set(key, mark);
      page.pushOperators(
        pushGraphicsState(),
        setGraphicsState(page.node.newExtGState('Faint', mark.look)),
        drawObject(page.node.newXObject('Watermark', mark.all)),
        popGraphicsState(),
      );
    }
    for (const { x, y, spans, size: points = 12, font, colour } of sheet.texts) {
      let left = x;
      for (const span of spans) {
        const bottom = top - y;
        const width = typedWidth(span.text, points);
        const color = colour ? colourOf(colour) : undefined;
        page.drawText(span.text, { x: left, y: bottom, size: points, font: fonts.get(styleOf(span, font))!, color });
        if (span.underline) {
          const drop = points / 12;
          const start = { x: left, y: bottom - 1.6 * drop };
          page.drawLine({ start, end: { ...start, x: left + width }, thickness: 0.6 * drop });
        }
        left += width;
      }
    }
  }

  const made: Uint8Array[] = [];
  for (const stamp of stamps) {
    for (const mark of marked.values()) await draw(stamp, mark);
    made.push(await pdf.save());
  }
  return made;
}

type Matrix = [number, number, number, number, number, number];

/** A watermark's place in the file, for pages of one size: one of it, everywhere it goes, and how faint it is. */
interface Marked {
  size: Size;
  one: PDFRef;
  all: PDFRef;
  look: PDFRef;
}

const noMark: PlacedMark = { mark: { width: 0, height: 0, paths: [], logo: null }, angle: 0, scale: 1, spots: [], opacity: 1 };

/** Hides whatever's drawn next that's outside a box. */
const onlyIn = (box: Box | undefined, top: number): PDFOperator[] =>
  box ? [rectangle(box.x, top - box.y - box.height, box.width, box.height), clip(), endPath()] : [];

/** Draws a shape. The file measures up from the bottom of the page, and everything here measures down from the top. */
function pathOperators({ d, x = 0, y = 0, scale = 1, fill, stroke, line = 1, dashes }: PlacedPath, top: number): PDFOperator[] {
  return [
    setLineJoin(LineJoinStyle.Round),
    ...drawSvgPath(d, {
      x,
      y: top - y,
      scale,
      color: fill ? colourOf(fill) : undefined,
      borderColor: stroke ? colourOf(stroke) : undefined,
      borderWidth: stroke ? line : 0,
      borderDashArray: dashes,
    }),
  ];
}
