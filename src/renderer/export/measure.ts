import fontkit from '@pdf-lib/fontkit';
import type { Measure } from '../../shared/print/paperwork';
import type { FontFiles } from './pdf';

/** Measures words exactly as they're printed, so the preview and the PDF break them in the same places. */
export function measureWith({ sans, sansBold }: Pick<FontFiles, 'sans' | 'sansBold'>) {
  const load = (file: Uint8Array) => {
    const font = fontkit.create(file);
    const widths = new Map<string, number>();
    const widthOf = (character: string) => {
      let width = widths.get(character);
      if (width === undefined) {
        width = font.glyphForCodePoint(character.codePointAt(0)!).advanceWidth / font.unitsPerEm;
        widths.set(character, width);
      }
      return width;
    };
    return { font, widthOf };
  };
  const [regular, bold] = [load(sans), load(sansBold)];
  const measure: Measure = (text, isBold) => {
    const { widthOf } = isBold ? bold : regular;
    let total = 0;
    for (const character of text) total += widthOf(character);
    return total;
  };
  /** Characters the font hasn't got, such as emoji. */
  const missingFrom = (text: string) =>
    [...new Set(text)].filter((character) => character !== '\n' && !regular.font.hasGlyphForCodePoint(character.codePointAt(0)!));
  return { measure, missingFrom };
}
