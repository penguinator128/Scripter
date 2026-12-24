import type { OPS as Operations, PDFPageProxy } from 'pdfjs-dist';
import type { Box, PageOfText, PageText } from '../../shared/convert/pages';

type Matrix = [number, number, number, number, number, number];

const multiply = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];

const asMatrix = (values: ArrayLike<number>) => Array.from(values).slice(0, 6) as Matrix;

/** The words on one page of a PDF, and the lines and boxes drawn around them. */
export async function readPage(page: PDFPageProxy, OPS: typeof Operations): Promise<PageOfText> {
  const viewport = page.getViewport({ scale: 1 });
  const whole = asMatrix(viewport.transform);
  // The fonts are only known once the page has been worked out, which is what the first of these does.
  const list = await page.getOperatorList();
  const content = await page.getTextContent();

  const lines: Box[] = [];
  const boxes: Box[] = [];
  let at = whole;
  const outer: Matrix[] = [];
  list.fnArray.forEach((operation, index) => {
    const values = list.argsArray[index];
    if (operation === OPS.save) outer.push(at);
    else if (operation === OPS.restore || operation === OPS.paintFormXObjectEnd) at = outer.pop() ?? at;
    else if (operation === OPS.transform) at = multiply(at, asMatrix(values));
    else if (operation === OPS.paintFormXObjectBegin) {
      outer.push(at);
      if (values?.[0]) at = multiply(at, asMatrix(values[0]));
    } else if (operation === OPS.constructPath) {
      for (const box of shapesIn(values?.[1]?.[0] ?? [], at)) {
        if (box.height <= 2 && box.width > 3) lines.push(box);
        else if (box.height > 12 && box.height < viewport.height * 0.6 && box.width > viewport.width * 0.3) boxes.push(box);
      }
    }
  });

  const texts = content.items.flatMap((item): PageText[] => {
    if (!('str' in item) || !item.str.trim()) return [];
    const [a, b, c, d, x, y] = multiply(whole, asMatrix(item.transform));
    const font = page.commonObjs.has(item.fontName) ? page.commonObjs.get(item.fontName) : null;
    const name = String(font?.name ?? '');
    const text: PageText = {
      text: item.str,
      x,
      y,
      width: item.width,
      size: Math.hypot(c, d),
      bold: Boolean(font?.bold || font?.black) || /bold|black|heavy|demi/i.test(name),
      italic: Boolean(font?.italic) || /italic|oblique/i.test(name),
      underline: false,
      ...((a <= 0 || Math.abs(b) > a * 0.1) && { isTurned: true }),
    };
    return text.isTurned ? [text] : underlined(text, lines);
  });
  return { width: viewport.width, height: viewport.height, texts, boxes };
}

/** The space each shape in a drawing takes up. Shapes come as one long list of numbers, starting with what each step does. */
function shapesIn(path: ArrayLike<number>, at: Matrix): Box[] {
  const shapes: number[][] = [];
  // Move, line, curve, short curve and close, and how many numbers come with each.
  const sizes = [2, 2, 6, 4, 0];
  for (let index = 0; index < path.length; ) {
    const step = path[index++]!;
    const count = sizes[step];
    if (count === undefined) break;
    if (step === 0) shapes.push([]);
    for (let end = index + count; index < end; index += 2) shapes.at(-1)?.push(path[index]!, path[index + 1]!);
  }
  return shapes.flatMap((points) => {
    if (points.length < 4) return [];
    const xs: number[] = [];
    const ys: number[] = [];
    for (let index = 0; index < points.length; index += 2) {
      const [, , , , x, y] = multiply(at, [1, 0, 0, 1, points[index]!, points[index + 1]!]);
      xs.push(x);
      ys.push(y);
    }
    const [left, top] = [Math.min(...xs), Math.min(...ys)];
    return [{ x: left, y: top, width: Math.max(...xs) - left, height: Math.max(...ys) - top }];
  });
}

/** Cuts words up wherever a line under them starts or ends. */
function underlined(text: PageText, lines: Box[]): PageText[] {
  const under = lines.filter(
    ({ x, y, width }) => y > text.y - 0.5 && y < text.y + text.size * 0.35 && x < text.x + text.width && x + width > text.x,
  );
  if (under.length === 0) return [text];
  const each = text.width / text.text.length;
  const parts: PageText[] = [];
  Array.from({ length: text.text.length }, (_, index) => {
    const middle = text.x + (index + 0.5) * each;
    const underline = under.some(({ x, width }) => middle > x && middle < x + width);
    const last = parts.at(-1);
    if (last && last.underline === underline) {
      last.text += text.text[index]!;
      last.width += each;
    } else parts.push({ ...text, text: text.text[index]!, x: text.x + index * each, width: each, underline });
  });
  return parts.filter((part) => part.text.trim());
}
