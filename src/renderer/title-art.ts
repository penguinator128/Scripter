import { readDataAddress } from '../shared/film/parts';
import type { Art, TitleFont } from '../shared/script/title-page';
import { keepPicture, pictureUrl } from './pictures';

interface LocalFont {
  family: string;
}
declare global {
  interface Window {
    queryLocalFonts?: () => Promise<LocalFont[]>;
  }
}

/** The names of the fonts installed on this computer. */
export async function installedFonts(): Promise<string[]> {
  try {
    const fonts = (await window.queryLocalFonts?.()) ?? [];
    // Names that start with a dot are the system's own, and aren't meant for documents.
    const families = new Set(fonts.map(({ family }) => family).filter((name) => !name.startsWith('.')));
    return [...families].sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

/** What to say about a picture that won't open. */
export const unreadable = 'That picture couldn’t be read. Try a JPEG or a PNG.';

/** Dots for each point, which is 432 to an inch: sharper than most printers. */
const sharpness = 6;

export function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width);
  canvas.height = Math.ceil(height);
  return { canvas, pen: canvas.getContext('2d')! };
}

/**
 * Keeps what's been drawn as one of the film's pictures, and gives back its name, or null if it's
 * too big. It's done straight away. `toBlob` would wait for a quiet moment, which can be seconds
 * later on a busy computer.
 */
export function keepCanvas(canvas: HTMLCanvasElement, type: 'image/png' | 'image/jpeg'): string | null {
  const drawn = readDataAddress(canvas.toDataURL(type, 0.85));
  return drawn ? keepPicture(drawn.bytes, drawn.type) : null;
}

/** Draws the title in one of your fonts. It gets smaller only if it wouldn't fit across the page. */
export function drawTitle(title: string, font: TitleFont, widest: number): Art | null {
  const rows = title.trim().split('\n');
  if (!title.trim() || !font.family) return null;
  const { pen: ruler } = canvasOf(1, 1);
  const styleAt = (size: number) =>
    `${font.italic ? 'italic ' : ''}${font.bold ? 700 : 400} ${size * sharpness}px ${JSON.stringify(font.family)}, serif`;
  const measure = (size: number) => {
    ruler.font = styleAt(size);
    return rows.map((row) => ruler.measureText(row));
  };
  const inkWidth = (row: TextMetrics) => row.actualBoundingBoxLeft + row.actualBoundingBoxRight;
  const wanted = Math.max(6, Math.min(300, font.size || 48));
  const full = Math.max(...measure(wanted).map(inkWidth), 1);
  const size = Math.min(wanted, (wanted * widest * sharpness) / full);

  const measured = measure(size);
  const step = size * 1.15 * sharpness;
  const top = Math.max(...measured.map((row) => row.actualBoundingBoxAscent)) + sharpness;
  const last = measured.at(-1)!;
  const width = Math.max(...measured.map(inkWidth)) + sharpness * 2;
  const height = top + step * (rows.length - 1) + Math.max(0, last.actualBoundingBoxDescent) + sharpness;
  if (!(width > 1 && height > 1)) return null;

  const { canvas, pen } = canvasOf(width, height);
  pen.font = styleAt(size);
  pen.fillStyle = '#000';
  rows.forEach((row, index) => {
    const ink = measured[index]!;
    pen.fillText(row, (width - inkWidth(ink)) / 2 + ink.actualBoundingBoxLeft, top + step * index);
  });
  const data = keepCanvas(canvas, 'image/png');
  return data ? { data, width: width / sharpness, height: height / sharpness } : null;
}

/** Reads a photo or drawing, makes it small enough to keep in the project, and gives back its name. */
export async function readPicture(file: File, widest: number): Promise<string | null> {
  const address = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = address;
    await image.decode();
    const scale = Math.min(1, widest / (image.naturalWidth || widest));
    const { canvas, pen } = canvasOf((image.naturalWidth || widest) * scale, (image.naturalHeight || widest) * scale);
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    return keepCanvas(canvas, 'image/jpeg');
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(address);
  }
}

const biggest = 2400;

/** Reads a PNG or SVG, and keeps only its picture. Null means it couldn't be read. */
export async function readLogo(file: File, startingWidth: number): Promise<Art | null> {
  const address = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = address;
    await image.decode();
    // Some SVGs don't say how big they are.
    const { naturalWidth: width = 0, naturalHeight: height = 0 } = image;
    const shape = width > 0 && height > 0 ? height / width : 0.5;
    const isDrawing = file.type === 'image/svg+xml';
    const dots = isDrawing ? biggest : Math.min(biggest, width || biggest);
    const { canvas, pen } = canvasOf(dots, dots * shape);
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    const data = keepCanvas(canvas, 'image/png');
    return data ? { data, width: startingWidth, height: startingWidth * shape } : null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(address);
  }
}

/** A smaller copy of a logo, written out as text so it can be kept with your settings instead of in a film. */
export async function logoAsText(picture: string, widest = 700): Promise<string | null> {
  try {
    const image = new Image();
    image.src = pictureUrl(picture);
    await image.decode();
    const scale = Math.min(1, widest / image.naturalWidth);
    const { canvas, pen } = canvasOf(image.naturalWidth * scale, image.naturalHeight * scale);
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}
