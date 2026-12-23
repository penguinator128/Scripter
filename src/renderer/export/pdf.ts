import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, type PDFFont } from 'pdf-lib';
import type { Span } from '../../shared/script/layout';
import { boxLine, characterWidth, type Sheets } from '../../shared/script/sheets';
import { columns } from '../../shared/script/wrap';

export type FontStyle = 'regular' | 'bold' | 'italic' | 'boldItalic';
export type FontFiles = Record<FontStyle, Uint8Array>;

const styleOf = ({ bold, italic }: Span): FontStyle =>
  bold ? (italic ? 'boldItalic' : 'bold') : italic ? 'italic' : 'regular';

export async function makePdf(
  { paper, sheets }: Sheets,
  details: { title: string; author: string; app: string },
  files: FontFiles,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(details.title);
  if (details.author) pdf.setAuthor(details.author);
  pdf.setCreator(details.app);
  pdf.setProducer(details.app);

  // Only the styles that are used go into the file, which keeps it small.
  const fonts = new Map<FontStyle, PDFFont>();
  for (const style of new Set(sheets.flatMap(({ texts }) => texts.flatMap(({ spans }) => spans.map(styleOf))))) {
    const options = { subset: true, features: { liga: false, kern: false } };
    fonts.set(style, await pdf.embedFont(files[style], options));
  }

  for (const sheet of sheets) {
    const page = pdf.addPage([paper.width, paper.height]);
    for (const { x, y, width, height } of sheet.boxes) {
      page.drawRectangle({ x, y: paper.height - y - height, width, height, borderWidth: boxLine });
    }
    for (const { x, y, spans } of sheet.texts) {
      let left = x;
      for (const span of spans) {
        const bottom = paper.height - y;
        const width = columns(span.text) * characterWidth;
        page.drawText(span.text, { x: left, y: bottom, size: 12, font: fonts.get(styleOf(span))! });
        if (span.underline) {
          const start = { x: left, y: bottom - 1.6 };
          page.drawLine({ start, end: { ...start, x: left + width }, thickness: 0.6 });
        }
        left += width;
      }
    }
  }
  return pdf.save();
}
