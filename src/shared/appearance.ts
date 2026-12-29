import type { Preferences } from './preferences';

/** A set of colours that go together. */
export interface Palette {
  name: string;
  /** Which colour its greys lean towards, in degrees around the colour wheel, and how far. */
  hue: number;
  /** In the dark, then in the light, where a little goes a long way. */
  tint: [dark: number, light: number];
  /** Its accent colour in the dark, then in the light. */
  accent: [dark: string, light: string];
}

export const palettes: Palette[] = [
  { name: 'Graphite', hue: 0, tint: [0, 0], accent: ['#5e93c4', '#2f6ca3'] },
  { name: 'Noir', hue: 0, tint: [0, 0], accent: ['#c4c4c4', '#3f3f3f'] },
  { name: 'Midnight', hue: 268, tint: [0.026, 0.012], accent: ['#7f9bea', '#3f5cbd'] },
  { name: 'Lagoon', hue: 205, tint: [0.02, 0.01], accent: ['#4aafb0', '#157477'] },
  { name: 'Forest', hue: 150, tint: [0.017, 0.011], accent: ['#7fb27b', '#3b763c'] },
  { name: 'Sand', hue: 82, tint: [0.017, 0.016], accent: ['#d1a45b', '#8a5c14'] },
  { name: 'Ember', hue: 42, tint: [0.017, 0.012], accent: ['#de8259', '#ab4a1f'] },
  { name: 'Plum', hue: 330, tint: [0.02, 0.011], accent: ['#cb86b4', '#93396e'] },
];

/** Accent colours to choose from. Any other colour works too. */
export const accents: [colour: string, name: string][] = [
  ['#5e93c4', 'Blue'], ['#3fa6a3', 'Teal'], ['#6fa858', 'Green'], ['#cfa32e', 'Gold'],
  ['#dc7f40', 'Orange'], ['#cd5c54', 'Red'], ['#c76c9c', 'Pink'], ['#8f79c8', 'Purple'],
];
/** Colours for the area around the page. */
export const desks: [colour: string, name: string][] = [
  ['#535353', 'Grey'], ['#2b2b2b', 'Charcoal'], ['#000000', 'Black'], ['#b9b9b9', 'Silver'], ['#ffffff', 'White'],
  ['#e8dfce', 'Cream'], ['#1f2c42', 'Navy'], ['#56695b', 'Moss'], ['#4b3648', 'Plum'], ['#855845', 'Clay'],
];

/** What you've chosen, once "match my computer" has been worked out. */
export interface Look
  extends Pick<Preferences, 'palette' | 'darkness' | 'lightness' | 'accent' | 'desk' | 'strongContrast' | 'darkPage'> {
  isLight: boolean;
}

export type Colours = Record<
  | 'window' | 'panel' | 'bar' | 'desk' | 'field' | 'hover' | 'divider' | 'edge'
  | 'text' | 'quiet-text' | 'problem' | 'desk-text'
  | 'accent' | 'accent-text' | 'button' | 'button-text' | 'selection'
  | 'dark-page' | 'page-edge' | 'page-selection' | 'line-light',
  string
>;

/** Works out "match my computer", and picks out the settings that change colours. */
export const lookOf = (preferences: Preferences, isSystemDark: boolean): Look => ({
  ...preferences,
  isLight: preferences.theme === 'auto' ? !isSystemDark : preferences.theme === 'light',
});

/** The page itself, and the words on it. script-page.css has the same ones. */
const paper = { light: '#fdfdfb', ink: '#1b1c1e', darkInk: '#dfe0e2' };

/** Where each slider starts. */
export const normalDarkness = 40;
export const normalLightness = 60;

/** Enough contrast to read small words comfortably. These are the usual accessibility limits. */
const enough = { text: 7, quiet: 4.5, shape: 3 };
const strong = { text: 12, quiet: 7, shape: 3 };

/** Every colour in the window. Words are lightened or darkened until they're easy to read. */
export function coloursFor(look: Look): Colours {
  const palette = palettes.find(({ name }) => name === look.palette) ?? palettes[0]!;
  const least = look.strongContrast ? strong : enough;
  const shade = (level: number) => tinted(level, palette.hue, palette.tint[look.isLight ? 1 : 0]);
  const levels = look.isLight ? lightLevels(look.lightness) : darkLevels(look.darkness);

  const [window, panel, bar, field, hover] = [levels.window, levels.panel, levels.bar, levels.field, levels.hover].map(shade) as
    [string, string, string, string, string];
  const surfaces = [window, panel, bar, field];
  const everywhere = [...surfaces, hover];
  const desk = look.desk || shade(levels.desk);

  const text = readable(readable(shade(look.isLight ? 31 : 214), surfaces, least.text), [hover], enough.quiet);
  const quiet = readable(shade(look.isLight ? 93 : 155), everywhere, least.quiet);
  const chosen = look.accent || palette.accent[look.isLight ? 1 : 0];
  const accent = readable(chosen, surfaces, least.shape);
  // White words suit most colours. The lightest ones, such as yellow, need black.
  const buttonText = contrast(chosen, '#ffffff') >= 2.6 ? '#ffffff' : '#000000';

  const darkPage = shade(look.isLight ? 45 : Math.min(45, levels.panel * 1.18));
  const page = look.darkPage ? darkPage : paper.light;
  const edge = shade(levels.edge);
  return {
    window, panel, bar, desk, field, hover,
    divider: shade(levels.divider),
    edge: look.strongContrast ? readable(edge, surfaces, least.shape) : edge,
    text,
    'quiet-text': quiet,
    problem: readable(look.isLight ? '#a5402c' : '#e2a08f', everywhere, least.quiet),
    'desk-text': readable(quiet, [desk], enough.quiet),
    accent,
    'accent-text': readable(accent, everywhere, enough.quiet),
    button: readable(chosen, [buttonText], enough.quiet),
    'button-text': buttonText,
    selection: wash(accent, field, text),
    'dark-page': darkPage,
    // A page the same colour as what's around it gets a thin line, so you can still see where it ends.
    'page-edge': contrast(page, desk) < 1.35 ? readable(edge, [page, desk], 1.6) : 'transparent',
    'page-selection': wash(accent, page, look.darkPage ? paper.darkInk : paper.ink),
    'line-light': mix(accent, page, 0.1),
  };
}

type Levels = Record<'window' | 'panel' | 'bar' | 'desk' | 'field' | 'hover' | 'divider' | 'edge', number>;

/** From a soft grey to completely black. Levels are plain greys, where 0 is black and 255 is white. */
function darkLevels(darkness: number): Levels {
  const amount =
    darkness <= normalDarkness
      ? 1 + (0.6 * (normalDarkness - darkness)) / normalDarkness
      : (100 - darkness) / (100 - normalDarkness);
  const nearBlack = 8 * Math.max(0, 1 - amount);
  const panel = 38 * amount;
  return {
    window: 28 * amount,
    panel,
    bar: 47 * amount,
    desk: 83 * amount,
    field: 27 * amount,
    hover: panel + 20 + nearBlack,
    // Lines between panels are darker than the panels, until there's nothing darker left.
    divider: panel >= 26 ? panel - 18 : panel + 16 + (12 * (26 - panel)) / 26,
    edge: panel + 34 + nearBlack,
  };
}

/** From a soft grey to completely white. */
function lightLevels(lightness: number): Levels {
  const up = Math.max(0, (lightness - normalLightness) / (100 - normalLightness));
  const down = Math.max(0, (normalLightness - lightness) / normalLightness);
  const move = (level: number) => level + (255 - level) * up - level * 0.22 * down;
  const panel = move(241);
  return {
    window: move(220),
    panel,
    bar: move(228),
    desk: move(185),
    field: move(255),
    hover: panel - 25,
    divider: panel - 47,
    edge: panel - 52,
  };
}

/** Moves a colour lighter or darker, as little as possible, until it stands out from everything behind it. */
export function readable(colour: string, behind: string[], least: number): string {
  const worst = (tried: string) => Math.min(...behind.map((back) => contrast(tried, back)));
  if (worst(colour) >= least) return colour;
  const [start, chroma, hue] = toLch(colour);
  for (let step = 0.01; step <= 1; step += 0.01) {
    for (const lightness of [start + step, start - step]) {
      if (lightness < 0 || lightness > 1) continue;
      const tried = fromLch(lightness, chroma, hue);
      if (worst(tried) >= least) return tried;
    }
  }
  return worst('#ffffff') >= worst('#000000') ? '#ffffff' : '#000000';
}

/** The strongest wash of a colour that still leaves the words on top easy to read. */
function wash(colour: string, behind: string, words: string): string {
  for (let amount = 0.45; amount > 0.05; amount -= 0.05) {
    const mixed = mix(colour, behind, amount);
    if (contrast(mixed, words) >= enough.quiet) return mixed;
  }
  return behind;
}

// Colour sums. A colour is written as #rrggbb.

/** How much two colours stand out from each other, from 1 for the same to 21 for black and white. */
export function contrast(a: string, b: string): number {
  const [light, dark] = [brightness(a), brightness(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

export const isColour = (text: string) => /^#[0-9a-f]{6}$/i.test(text);

const toLinear = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const fromLinear = (value: number) => (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055);

/** One colour over another. An amount of 1 is all of it, and 0 is none. */
export function mix(top: string, behind: string, amount: number): string {
  const back = toRgb(behind);
  return toHex(toRgb(top).map((value, index) => value * amount + back[index]! * (1 - amount)));
}

const toRgb = (colour: string) => [1, 3, 5].map((start) => parseInt(colour.slice(start, start + 2), 16) / 255);
const toHex = (rgb: number[]) =>
  `#${rgb.map((value) => Math.round(Math.min(1, Math.max(0, value)) * 255).toString(16).padStart(2, '0')).join('')}`;

/** From 0 for black to 1 for white, going by how bright it looks. */
export function brightness(colour: string): number {
  const [red, green, blue] = toRgb(colour).map(toLinear) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** A grey that leans towards the palette's colour. Pure black and pure white stay as they are. */
function tinted(level: number, hue: number, tint: number): string {
  const grey = Math.min(255, Math.max(0, level)) / 255;
  const lightness = Math.cbrt(toLinear(grey));
  return fromLch(lightness, tint * Math.min(1, lightness * 4, (1 - lightness) * 25), hue);
}

/** Lightness, strength and hue, in the OKLCH colour space, where equal steps look equal. */
function toLch(colour: string): [number, number, number] {
  const [red, green, blue] = toRgb(colour).map(toLinear) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const m = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const s = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const b = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(a, b), (Math.atan2(b, a) * 180) / Math.PI];
}

function fromLch(lightness: number, chroma: number, hue: number): string {
  const angle = (hue * Math.PI) / 180;
  // Very light and very dark colours can't be as strong, so the strength eases off until it fits.
  for (let strength = chroma; ; strength *= 0.9) {
    const a = Math.cos(angle) * strength;
    const b = Math.sin(angle) * strength;
    const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
    if (strength < 0.001 || rgb.every((value) => value >= -0.0005 && value <= 1.0005)) {
      return toHex(rgb.map((value) => fromLinear(Math.min(1, Math.max(0, value)))));
    }
  }
}
