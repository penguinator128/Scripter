import type { Font, Path } from '@pdf-lib/fontkit';
import { type Lettering, type Mark, type MarkLine, type Watermark, writtenLines } from '../../shared/script/watermark';
import { markFont } from './mark-fonts';

/** Its typings leave this out. It gives back a new shape, and never changes the one it's given. */
type Shape = Path & { transform(a: number, b: number, c: number, d: number, e: number, f: number): Shape };

/** One line of a watermark, with its start at 0, 0. */
interface Drawn {
  d: string;
  size: number;
  /** Where there's ink. Letters like "g" hang below 0. */
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface DrawnMark {
  mark: Mark;
  /** Characters none of the fonts have, such as emoji. They're left out. */
  missing: string[];
}

/** Draws a watermark's words as shapes, so it looks the same everywhere. */
export async function drawMark(design: Watermark): Promise<DrawnMark> {
  const missing = new Set<string>();
  const lines: Drawn[] = [];
  for (const line of writtenLines(design)) {
    const drawn = await drawLine(line, missing);
    if (drawn) lines.push(drawn);
  }

  // Each line's distance from the one above depends on how big they both are.
  const downs: number[] = [];
  let down = 0;
  for (const [index, { size }] of lines.entries()) {
    const above = lines[index - 1];
    if (above) down += design.leading * (0.24 * above.size + 0.76 * size);
    downs.push(down);
  }
  let top = Math.min(...lines.map((line, index) => downs[index]! + line.top));
  let bottom = Math.max(...lines.map((line, index) => downs[index]! + line.bottom));

  const { logo } = design;
  const picture = logo && { data: logo.picture, x: 0, y: 0, width: logo.width, height: logo.width * logo.shape };
  if (picture && lines.length === 0) [top, bottom] = [0, picture.height];
  else if (picture) {
    const gap = 0.35 * (logo.isBelow ? lines.at(-1)! : lines[0]!).size * design.leading;
    picture.y = logo.isBelow ? bottom + gap : top - gap - picture.height;
    top = Math.min(top, picture.y);
    bottom = Math.max(bottom, picture.y + picture.height);
  }
  if (lines.length === 0 && !picture) return { mark: { width: 0, height: 0, paths: [], logo: null }, missing: [...missing] };

  // At a side of the page they line up with that side. Anywhere else they're centred.
  const width = Math.max(picture?.width ?? 0, ...lines.map(({ left, right }) => right - left));
  const start = (size: number) => {
    const side = design.isRepeated ? 'middle' : design.across;
    return side === 'left' ? -width / 2 : side === 'right' ? width / 2 - size : -size / 2;
  };
  const middle = (top + bottom) / 2;
  return {
    mark: {
      width,
      height: bottom - top,
      paths: lines.map(({ d, left, right }, index) => ({
        d, x: start(right - left) - left, y: downs[index]! - middle, fill: design.colour,
      })),
      logo: picture && { ...picture, x: start(picture.width), y: picture.y - middle },
    },
    missing: [...missing],
  };
}

async function drawLine({ text, size, spacing, ...lettering }: MarkLine, missing: Set<string>): Promise<Drawn | null> {
  let d = '';
  let x = 0;
  const [left, right, top, bottom]: number[][] = [[], [], [], []];
  for (const run of await runsOf(text.trim(), lettering, missing)) {
    const scale = size / run.font.unitsPerEm;
    // Letters that join up can't be spread out.
    const joins = spacing === 0;
    const { glyphs, positions } = run.font.layout(run.text, { liga: joins, clig: joins, calt: joins });
    for (const [index, glyph] of glyphs.entries()) {
      const { xAdvance, xOffset, yOffset } = positions[index]!;
      const shape = (glyph.path as Shape).transform(scale, 0, 0, -scale, x + xOffset * scale, -yOffset * scale);
      const { minX, maxX, minY, maxY } = shape.bbox;
      if (Number.isFinite(minX) && maxX > minX) {
        d += shape.toSVG();
        left!.push(minX);
        right!.push(maxX);
        top!.push(minY);
        bottom!.push(maxY);
      }
      x += xAdvance * scale + spacing * size;
    }
  }
  if (!d) return null;
  return { d, size, left: Math.min(...left!), right: Math.max(...right!), top: Math.min(...top!), bottom: Math.max(...bottom!) };
}

/** The font you chose, with Inter for any characters it hasn't got. */
async function runsOf(text: string, { font, weight }: Pick<Lettering, 'font' | 'weight'>, missing: Set<string>) {
  const chosen = await markFont(font, weight);
  const has = (one: Font, character: string) => one.hasGlyphForCodePoint(character.codePointAt(0)!);
  const others = font === 'inter' || [...text].every((character) => has(chosen, character)) ? [] : [await markFont('inter', weight)];
  const runs: { font: Font; text: string }[] = [];
  for (const character of text) {
    const found = [chosen, ...others].find((one) => has(one, character));
    const last = runs.at(-1);
    if (!found) {
      // Some emoji are followed by something you can't see, which nobody needs to hear about.
      if (/[^\p{C}\p{M}\s]/u.test(character)) missing.add(character);
    } else if (last?.font === found) last.text += character;
    else runs.push({ font: found, text: character });
  }
  return runs;
}
