import { type Canvas, createCanvas, loadImage } from '@napi-rs/canvas';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

/** Draws one page of a PDF with a different library from the one that made it. Pages start at 1. */
export async function drawPage(contents: Uint8Array, number: number, width: number): Promise<Canvas> {
  const pdf = await getDocument({ data: new Uint8Array(contents), verbosity: 0 }).promise;
  const page = await pdf.getPage(number);
  const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
  const canvas = createCanvas(Math.round(viewport.width), Math.round(viewport.height));
  // Its own canvas is close enough to a browser's for this.
  await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise;
  await pdf.loadingTask.destroy();
  return canvas;
}

export async function openPicture(png: Uint8Array): Promise<Canvas> {
  const picture = await loadImage(png);
  const canvas = createCanvas(picture.width, picture.height);
  canvas.getContext('2d').drawImage(picture, 0, 0);
  return canvas;
}

/** How dark each small square of a picture is, from 0 to 255. */
function shades(canvas: Canvas, across: number, down: number): number[][] {
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
  const sums = Array.from({ length: down }, () => Array.from({ length: across }, () => ({ total: 0, count: 0 })));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const square = sums[Math.min(down - 1, Math.floor((y * down) / height))]![Math.min(across - 1, Math.floor((x * across) / width))]!;
      const at = 4 * (y * width + x);
      square.total += 255 - (0.3 * data[at]! + 0.59 * data[at + 1]! + 0.11 * data[at + 2]!);
      square.count += 1;
    }
  }
  return sums.map((row) => row.map(({ total, count }) => total / count));
}

/**
 * How different two pictures of a page look, square by square, so it doesn't matter how each one draws
 * the edges of its letters. 0 is the same, and 255 is black on one and white on the other. The very
 * edge of the paper is left out, because a page is never exactly so many dots high.
 */
export function difference(one: Canvas, other: Canvas): { most: number; usual: number } {
  if (Math.abs(one.width - other.width) > 1 || Math.abs(one.height - other.height) > 2) {
    throw new Error(`The pages aren't the same size: ${one.width} × ${one.height} and ${other.width} × ${other.height}`);
  }
  // Squares of about eight dots, which is a couple of letters, however small the page is.
  const [across, down] = [Math.round(one.width / 8), Math.round(one.height / 8)];
  const [a, b] = [shades(one, across, down), shades(other, across, down)];
  const inside = <T>(list: T[]) => list.slice(1, -1);
  const all = inside(a).flatMap((row, y) => inside(row).map((shade, x) => Math.abs(shade - b[y + 1]![x + 1]!)));
  return { most: Math.max(...all), usual: all.reduce((sum, one) => sum + one, 0) / all.length };
}

/** Whether everything's in the same place on both, which means moving one of them by 1.5 mm any way at all makes them less alike. */
export function linesUp(one: Canvas, other: Canvas): boolean {
  const step = Math.round(other.width / 140);
  const moved = (x: number, y: number) => {
    const canvas = createCanvas(other.width, other.height);
    const pen = canvas.getContext('2d');
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(other, x, y);
    return difference(one, canvas).usual;
  };
  const here = difference(one, other).usual;
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([x, y]) => moved(x! * step, y! * step) > here);
}
