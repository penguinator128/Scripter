import fontkit from '@pdf-lib/fontkit';
import { degrees, PDFDocument, type PDFFont, type PDFImage, rgb } from 'pdf-lib';
import { paperColours } from '../../shared/script/paper-colours';
import type { Span } from '../../shared/script/layout';
import { boxLine, characterWidth, type Sheets, watermarkOpacity } from '../../shared/script/sheets';
import { columns } from '../../shared/script/wrap';

export type FontStyle = 'regular' | 'bold' | 'italic' | 'boldItalic';
export type FontFiles = Record<FontStyle, Uint8Array>;

const styleOf = ({ bold, italic }: Span): FontStyle =>
  bold ? (italic ? 'boldItalic' : 'bold') : italic ? 'italic' : 'regular';

export async function makePdf(
  { paper, sheets }: Sheets,
  details: { title: string; author: string; app: string },
  files: FontFiles,
  /** Finds a picture by its name. */
  readPicture: (name: string) => Uint8Array | null = () => null,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(details.title);
  if (details.author) pdf.setAuthor(details.author);
  pdf.setCreator(details.app);
  pdf.setProducer(details.app);

  // Only the styles that are used go into the file, which keeps it small.
  const fonts = new Map<FontStyle, PDFFont>();
  const styles = new Set(sheets.flatMap(({ texts }) => texts.flatMap(({ spans }) => spans.map(styleOf))));
  if (sheets.some(({ watermark }) => watermark)) styles.add('bold');
  for (const style of styles) {
    const options = { subset: true, features: { liga: false, kern: false } };
    fonts.set(style, await pdf.embedFont(files[style], options));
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

  for (const sheet of sheets) {
    const page = pdf.addPage([paper.width, paper.height]);
    if (sheet.colour && sheet.colour !== 'white') {
      const hex = Number.parseInt(paperColours[sheet.colour].slice(1), 16);
      const color = rgb((hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
      page.drawRectangle({ x: 0, y: 0, width: paper.width, height: paper.height, color });
    }
    if (sheet.watermark) {
      const { text, size, angle } = sheet.watermark;
      const turn = (angle * Math.PI) / 180;
      const half = (columns(text) * characterWidth * (size / 12)) / 2;
      const drop = size * 0.3;
      page.drawText(text, {
        x: paper.width / 2 - half * Math.cos(turn) + drop * Math.sin(turn),
        y: paper.height / 2 - half * Math.sin(turn) - drop * Math.cos(turn),
        size,
        font: fonts.get('bold')!,
        rotate: degrees(angle),
        opacity: watermarkOpacity,
      });
    }
    for (const { x, y, width, height, data } of sheet.images) {
      const picture = await embed(data);
      if (picture) page.drawImage(picture, { x, y: paper.height - y - height, width, height });
    }
    for (const { x, y, width, height } of sheet.boxes) {
      page.drawRectangle({ x, y: paper.height - y - height, width, height, borderWidth: boxLine });
    }
    for (const { x, y, spans, size = 12 } of sheet.texts) {
      let left = x;
      for (const span of spans) {
        const bottom = paper.height - y;
        const width = columns(span.text) * characterWidth * (size / 12);
        page.drawText(span.text, { x: left, y: bottom, size, font: fonts.get(styleOf(span))! });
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
