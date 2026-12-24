import {
  concatTransformationMatrix, degrees, drawObject, PDFDocument, PDFName, popGraphicsState, pushGraphicsState, StandardFonts,
} from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readPdf } from '../../src/renderer/pdf/read-pdf';
import { textOfRuns } from '../../src/shared/convert/inline';
import type { ReadScript } from '../../src/shared/convert/read-lines';

/** Reads a PDF as a script, the way the app does. */
export async function importPdf(bytes: Uint8Array): Promise<ReadScript> {
  const pdf = await getDocument({ data: new Uint8Array(bytes), verbosity: 0, fontExtraProperties: true }).promise;
  return (await readPdf(pdf))!;
}

/**
 * What was read, one line each: its type, a ? when it isn't sure, and its words. Bold is in *stars* and
 * underlined words are in _lines_.
 */
export const linesRead = ({ lines }: ReadScript) =>
  lines.map(({ type, confidence, runs, half }) => {
    const words = runs.map(({ text, bold, underline }) => (bold ? `*${text}*` : underline ? `_${text}_` : text)).join('');
    return `${half ? `${half} ` : ''}${type}${confidence === 'unsure' ? '?' : ''}: ${words}`;
  });
export const wordsRead = ({ lines }: ReadScript) => lines.map(({ runs }) => textOfRuns(runs));

/**
 * Prints pages the way another app might. Each letter of a page is a tenth of an inch across and each
 * row is a sixth of an inch down, the same as on a typewriter. *Stars* are bold and _lines_ are underlined.
 */
export async function printGrid(
  pages: string[],
  { size = [612, 792] as [number, number], shift = 0, watermark = '' } = {},
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const [plain, bold] = [await pdf.embedFont(StandardFonts.Courier), await pdf.embedFont(StandardFonts.CourierBold)];
  for (const text of pages) {
    const page = pdf.addPage(size);
    if (watermark) page.drawText(watermark, { x: 150, y: 250, size: 70, font: bold, rotate: degrees(50), opacity: 0.2 });
    text.replace(/^\n/, '').split('\n').forEach((row, index) => {
      const y = size[1] - 36 - 12 * (index + 1);
      let hidden = 0;
      for (const { 0: found, index: column } of row.matchAll(/\*[^*\s][^*]*\*|_[^_]+_|(?:(?! {3})[^*_])+|\*/g)) {
        const isBold = /^\*.+\*$/.test(found);
        const isUnderlined = /^_.+_$/.test(found);
        const words = isBold || isUnderlined ? found.slice(1, -1) : found;
        const x = shift + (column - hidden + words.length - words.trimStart().length) * 7.2;
        if (isBold || isUnderlined) hidden += 2;
        if (!words.trim()) continue;
        page.drawText(words.trim(), { x, y, size: 12, font: isBold ? bold : plain });
        const line = { start: { x, y: y - 1.5 }, end: { x: x + words.length * 7.2, y: y - 1.5 }, thickness: 0.7 };
        if (isUnderlined) page.drawLine(line);
      }
    });
  }
  return pdf.save();
}

interface Flowing {
  text: string;
  left?: number;
  width?: number;
  isCentred?: boolean;
  /** Empty rows above it. */
  gap?: number;
  isBold?: boolean;
}

/** Prints paragraphs in an ordinary font, wrapped by how wide the words are, the way a word processor does. */
export async function printFlow(paragraphs: Flowing[], font: 'TimesRoman' | 'Helvetica', size: number): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const plain = await pdf.embedFont(StandardFonts[font]);
  const bold = await pdf.embedFont(StandardFonts[`${font}Bold`]);
  let page = pdf.addPage([595, 842]);
  let number = 1;
  let y = 770 - size;
  const finish = () => page.drawText(String(number++), { x: 294, y: 36, size: 10, font: plain });
  for (const { text, left = 0, width = 451, isCentred, gap = 1, isBold } of paragraphs) {
    const face = isBold ? bold : plain;
    const rows = [''];
    for (const word of text.split(' ')) {
      const longer = `${rows.at(-1)} ${word}`.trim();
      if (face.widthOfTextAtSize(longer, size) > width) rows.push(word);
      else rows[rows.length - 1] = longer;
    }
    y -= gap * size * 1.2;
    for (const row of rows) {
      if (y < 72) {
        finish();
        page = pdf.addPage([595, 842]);
        y = 770 - size;
      }
      page.drawText(row, { x: 72 + left + (isCentred ? (width - face.widthOfTextAtSize(row, size)) / 2 : 0), y, size, font: face });
      y -= size * 1.2;
    }
  }
  finish();
  return pdf.save();
}

// A black square in the middle of a white one, in the two kinds of picture that scanners used to make.
const jpeg2000 =
  '/0//UQApAAAAAAAwAAAAMAAAAAAAAAAAAAAAMAAAADAAAAAAAAAAAAABBwEB/1IADAAAAAEABQQEAAH/XAATQEBISFBISFBISFBISFBISFD/ZAAlAAFDcmVhdGVkIGJ5IE9wZW5KUEVH' +
  'IHZlcnNpb24gMi41LjT/kAAKAAAAAAFsAAH/k9+AMAQMhH5Xf8/ADn4AcPtAgAw/WAw/VgmX35hl+YbPzCwYTK4EclOOtusv6+sTae98uUIl2h6Al5wvGxkK4mmCmQo87knH2jcfaOQP' +
  'nKgYbUpJ0pszANoM5W00igSkXXI0HdfRcT8/CrcbD/jFeHiN8EEP/gIPrrQYPyFdxZHsAY+IEf9/FfDy1fk9CDdG2CnISMFC6aOru2Zqz8CWfgRw+0UAWoOSQao2DMJK1oioX9khyqeo' +
  'RyoKNpk4UuJ097VqxOUuvB9GTyiu02b+2SEISBPX11qyzpO8WYKcApbgq0zO4PtrFsy1ob7HHcfRBvHdna00e/zugz9jx4ABW2/PwJZ+BLD7QsCJeApPDrMIGzNcVe3PLKFoeFF9bWnc' +
  'bfII5Prbl6fStuWYOFtvixIDVWtaZnVK4jQG2RpoCZVdUhaLEpmnjz4/7EILGtKKCG1Sh4jHSt4p8fX/ZFg//9k=';
const jbig2 = 'AAAAADAAAQAAABMAAAAwAAAAMAAAAAAAAAAAAAAAAAAAASYAAQAAACwAAAAwAAAAMAAAAAAAAAAAAAEmoMn///yHUf//////////////+P///wAQAQ==';

/** Two pages from an old scanner, then one with a heart, in a font that every PDF reader is meant to have. */
export async function printOddities(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (const [data, filter] of [[jpeg2000, 'JPXDecode'], [jbig2, 'JBIG2Decode']] as const) {
    const picture = pdf.context.register(
      pdf.context.stream(Uint8Array.from(Buffer.from(data, 'base64')), {
        Type: 'XObject', Subtype: 'Image', Width: 48, Height: 48, Filter: filter, ColorSpace: 'DeviceGray', BitsPerComponent: filter === 'JPXDecode' ? 8 : 1,
      }),
    );
    const page = pdf.addPage([480, 480]);
    page.node.setXObject(PDFName.of('Scan'), picture);
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(480, 0, 0, 480, 0, 0), drawObject('Scan'), popGraphicsState());
  }
  const symbols = await pdf.embedFont(StandardFonts.ZapfDingbats);
  pdf.addPage([480, 480]).drawText('❤', { x: 100, y: 120, size: 300, font: symbols });
  return pdf.save();
}
