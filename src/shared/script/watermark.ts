import { brightness, isColour, mix } from '../appearance';
import type { Point } from '../film/people';
import type { PlacedPath, PlacedPicture, Sheet, Size } from '../print/sheet';

// Pale words or a logo behind the script, to say whose it is or who it's for.

export const markWeights = { light: 'Light', regular: 'Regular', bold: 'Bold', heavy: 'Heavy' } as const;
export type MarkWeight = keyof typeof markWeights;

/** The fonts a watermark can use, with the weights each one comes in. */
export const markFonts = {
  inter: { name: 'Inter', weights: ['light', 'regular', 'bold', 'heavy'] },
  courier: { name: 'Courier Prime', weights: ['regular', 'bold'] },
  garamond: { name: 'EB Garamond', weights: ['regular', 'bold'] },
  cinzel: { name: 'Cinzel', weights: ['regular', 'bold', 'heavy'] },
  oswald: { name: 'Oswald', weights: ['light', 'regular', 'bold'] },
} as const satisfies Record<string, { name: string; weights: readonly MarkWeight[] }>;
export type MarkFont = keyof typeof markFonts;

/** How some words are written. */
export interface Lettering {
  font: MarkFont;
  weight: MarkWeight;
  /** In points. */
  size: number;
  /** Extra space between letters, compared with their size. */
  spacing: number;
}
export interface MarkLine extends Lettering {
  text: string;
}

export interface Logo {
  /** The name of its picture. */
  picture: string;
  /** How wide it is, in points, and its height compared with that. */
  width: number;
  shape: number;
  /** Whether it's under the words instead of over them. */
  isBelow: boolean;
}

export const acrossChoices = { left: 'Left', middle: 'Middle', right: 'Right' } as const;
export const downChoices = { top: 'Top', middle: 'Middle', bottom: 'Bottom' } as const;

export interface Watermark {
  lines: MarkLine[];
  /** How somebody's name is written on their own copy. It goes under the other lines. */
  nameLine: Lettering;
  logo: Logo | null;
  colour: string;
  /** From 0 to 1. It's never drawn stronger than `mostOpacity`. */
  opacity: number;
  /** How far it turns up to the right, in degrees. */
  angle: number;
  /** From one line to the next, compared with their size. */
  leading: number;
  across: keyof typeof acrossChoices;
  down: keyof typeof downChoices;
  isRepeated: boolean;
  /** How far apart they are when it's repeated, in points. */
  gap: number;
  /** It's on every page of the script. These are the other places it can be. */
  onTitlePage: boolean;
  onOthers: boolean;
}

/** What can be typed or dragged to. */
export const markLimits = {
  size: [8, 300],
  spacing: [-0.1, 1],
  leading: [0.6, 3],
  angle: [-90, 90],
  gap: [10, 400],
  logo: [20, 560],
} as const satisfies Record<string, [number, number]>;

const plain: Lettering = { font: 'inter', weight: 'bold', size: 90, spacing: 0 };

export const blankMark: Watermark = {
  lines: [{ ...plain, text: '' }],
  nameLine: { ...plain, size: 36, weight: 'regular' },
  logo: null,
  colour: '#000000',
  opacity: 0.13,
  angle: 55,
  leading: 1.15,
  across: 'middle',
  down: 'middle',
  isRepeated: false,
  gap: 60,
  onTitlePage: false,
  onOthers: false,
};

/** Before 0.3 a watermark was only some words, and always looked like this. */
export function markFromWords(words: string): Watermark | null {
  const text = words.trim();
  if (!text) return null;
  // They got smaller to fit along the diagonal of a page.
  const size = Math.round(Math.min(130, 1238 / [...text].length));
  const line = { font: 'courier', weight: 'bold', size, spacing: 0 } as const;
  return { ...blankMark, lines: [{ ...line, text }], nameLine: { ...line, size: Math.min(size, 60) } };
}

/** The lines with something on them. */
export const writtenLines = ({ lines }: Watermark): MarkLine[] => lines.filter(({ text }) => text.trim());

/** Whether there'd be anything to see. */
export const isMark = (watermark: Watermark | null): watermark is Watermark =>
  watermark !== null && (writtenLines(watermark).length > 0 || watermark.logo !== null);

/** Whether it goes on a page. It's always on the script's. */
export const goesOn = ({ onTitlePage, onOthers }: Watermark, { from }: Pick<Sheet, 'from'>): boolean =>
  from === 'script' || (from === 'title page' ? onTitlePage : onOthers);

/** All its words on one row, for a list or a button. */
export const markWords = (watermark: Watermark): string => writtenLines(watermark).map(({ text }) => text.trim()).join(' ');

/** The same watermark with somebody's name under it. */
export const withName = (watermark: Watermark | null, name: string): Watermark => {
  const mark = watermark ?? blankMark;
  return { ...mark, lines: [...writtenLines(mark), { ...mark.nameLine, text: name }] };
};

/** Who gets a copy, from what's been typed. Nobody gets two. */
export const copiesFor = (typed: string[]): string[] => [...new Set(typed.map((name) => name.trim()).filter(Boolean))];

type Unknown = Record<string, unknown>;
const isObject = (value: unknown): value is Unknown => typeof value === 'object' && value !== null;
const within = ([least, most]: readonly [number, number], value: unknown, usual: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(most, Math.max(least, value)) : usual;
const oneOf = <T extends string>(choices: Record<T, unknown>, value: unknown, usual: T): T =>
  typeof value === 'string' && Object.hasOwn(choices, value) ? (value as T) : usual;

/** The weight of a font that's nearest to the one you'd like. */
export function weightIn(font: MarkFont, weight: MarkWeight): MarkWeight {
  const weights: readonly MarkWeight[] = markFonts[font].weights;
  if (weights.includes(weight)) return weight;
  return weight === 'heavy' ? 'bold' : 'regular';
}

function readLettering(saved: unknown, usual: Lettering): Lettering {
  const found = isObject(saved) ? saved : {};
  const font = oneOf(markFonts, found.font, usual.font);
  return {
    font,
    weight: weightIn(font, oneOf(markWeights, found.weight, usual.weight)),
    size: within(markLimits.size, found.size, usual.size),
    spacing: within(markLimits.spacing, found.spacing, usual.spacing),
  };
}

/** Reads a watermark that's been saved. Anything that's missing or doesn't make sense goes back to normal. */
export function readMark(saved: unknown): Watermark | null {
  if (typeof saved === 'string') return markFromWords(saved);
  if (!isObject(saved)) return null;
  const { logo } = saved;
  const yes = (value: unknown) => value === true;
  return {
    lines: (Array.isArray(saved.lines) ? saved.lines : []).flatMap((line) =>
      isObject(line) && typeof line.text === 'string' ? [{ ...readLettering(line, plain), text: line.text }] : [],
    ),
    nameLine: readLettering(saved.nameLine, blankMark.nameLine),
    logo:
      isObject(logo) && typeof logo.picture === 'string' && logo.picture
        ? {
            picture: logo.picture, width: within(markLimits.logo, logo.width, 200), shape: within([0.02, 50], logo.shape, 1), isBelow: yes(logo.isBelow),
          }
        : null,
    colour: typeof saved.colour === 'string' && isColour(saved.colour) ? saved.colour : blankMark.colour,
    opacity: within([0.01, 1], saved.opacity, blankMark.opacity),
    angle: within(markLimits.angle, saved.angle, blankMark.angle),
    leading: within(markLimits.leading, saved.leading, blankMark.leading),
    across: oneOf(acrossChoices, saved.across, 'middle'),
    down: oneOf(downChoices, saved.down, 'middle'),
    isRepeated: yes(saved.isRepeated),
    gap: within(markLimits.gap, saved.gap, blankMark.gap),
    onTitlePage: yes(saved.onTitlePage),
    onOthers: yes(saved.onOthers),
  };
}

// Looks to start from, and your own

/** A way to set out a watermark. It changes how it looks, and never its words. */
export interface MarkLook {
  name: string;
  /** How big its biggest line is. The others keep their sizes compared with it. */
  size: number;
  lettering: Omit<Lettering, 'size'>;
  design: Partial<Omit<Watermark, 'lines' | 'nameLine' | 'logo'>>;
}

const oneInTheMiddle = { across: 'middle', down: 'middle', isRepeated: false, colour: '#000000', opacity: 0.13, leading: 1.15 } as const;

export const markLooks: MarkLook[] = [
  { name: 'Diagonal', size: 90, lettering: { font: 'inter', weight: 'bold', spacing: 0 }, design: { ...oneInTheMiddle, angle: 55 } },
  { name: 'Typewriter', size: 90, lettering: { font: 'courier', weight: 'bold', spacing: 0 }, design: { ...oneInTheMiddle, angle: 55 } },
  { name: 'Film Title', size: 64, lettering: { font: 'cinzel', weight: 'regular', spacing: 0.12 }, design: { ...oneInTheMiddle, angle: 0 } },
  { name: 'Repeated', size: 18, lettering: { font: 'inter', weight: 'bold', spacing: 0.04 }, design: { ...oneInTheMiddle, angle: 30, isRepeated: true, gap: 70 } },
  { name: 'Up the Side', size: 30, lettering: { font: 'oswald', weight: 'regular', spacing: 0.12 }, design: { ...oneInTheMiddle, angle: 90, across: 'right', opacity: 0.22 } },
  { name: 'In the Corner', size: 12, lettering: { font: 'inter', weight: 'regular', spacing: 0.02 }, design: { ...oneInTheMiddle, angle: 0, across: 'right', down: 'bottom', opacity: 0.26 } },
];

/** The same words set out another way. */
export function withLook(watermark: Watermark, { size, lettering, design }: MarkLook): Watermark {
  const scale = size / Math.max(markLimits.size[0], ...watermark.lines.map((line) => line.size));
  const restyled = <T extends Lettering>(line: T): T => ({ ...line, ...lettering, size: Math.round(within(markLimits.size, line.size * scale, size)) });
  return { ...watermark, ...design, lines: watermark.lines.map(restyled), nameLine: restyled(watermark.nameLine) };
}

/** A watermark you've kept to use again. Its logo is kept with it, because it doesn't belong to one film. */
export interface SavedMark {
  name: string;
  design: Watermark;
}

// Keeping the script easy to read

/** How bright white paper still has to be with a watermark on it. Black words on that stand out ten times over. */
const leastBrightness = 0.5;

/** As strong as a colour can be while the script on top of it stays easy to read. Pale ones can be solid. */
export function mostOpacity({ colour, logo }: Pick<Watermark, 'colour' | 'logo'>): number {
  // A logo can have any colours in it, so it's treated as if it were black.
  const darkest = logo ? '#000000' : colour;
  for (let percent = 100; percent > 1; percent--) {
    if (brightness(mix(darkest, '#ffffff', percent / 100)) >= leastBrightness) return percent / 100;
  }
  return 0.01;
}

export const seenOpacity = (watermark: Watermark): number => Math.min(watermark.opacity, mostOpacity(watermark));

// Where it goes

/** A watermark that's been drawn, with its middle at 0, 0. Its letters are shapes, so it needs no fonts. */
export interface Mark extends Size {
  paths: PlacedPath[];
  logo: PlacedPicture | null;
}

/** Ready to go on any page. */
export interface Stamp {
  mark: Mark;
  design: Watermark;
}

export interface PlacedMark {
  mark: Mark;
  opacity: number;
  angle: number;
  scale: number;
  /** Where the middle of each one goes. */
  spots: Point[];
}

/** How near the edge of the page it can be. */
const edge = 36;

/** How much room something takes up once it's been turned. */
function turned({ width, height }: Size, angle: number): Size {
  const turn = (angle * Math.PI) / 180;
  const [across, up] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))];
  return { width: width * across + height * up, height: width * up + height * across };
}

/** Puts a watermark on a page. One that's too big gets smaller, so none of it is ever cut off. */
export function placeMark({ mark, design }: Stamp, page: Size): PlacedMark {
  const { angle, across, down, isRepeated, gap } = design;
  const whole = turned(mark, angle);
  const scale = Math.min(1, (page.width - 2 * edge) / whole.width, (page.height - 2 * edge) / whole.height);
  const around = { width: whole.width * scale, height: whole.height * scale };
  const placed = { mark, opacity: seenOpacity(design), angle, scale };
  if (!isRepeated) {
    const along = (room: number, size: number, where: 'left' | 'top' | 'middle' | 'right' | 'bottom') =>
      where === 'middle' ? room / 2 : where === 'left' || where === 'top' ? edge + size / 2 : room - edge - size / 2;
    return { ...placed, spots: [{ x: along(page.width, around.width, across), y: along(page.height, around.height, down) }] };
  }

  // Rows of them, going the way the words do, with every second row moved along by half.
  const turn = (angle * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const step = { x: Math.max(20, mark.width * scale + gap), y: Math.max(20, mark.height * scale + gap) };
  const reach = Math.hypot(page.width + around.width, page.height + around.height) / 2;
  const [columns, rows] = [Math.ceil(reach / step.x) + 1, Math.ceil(reach / step.y)];
  const spots: Point[] = [];
  for (let row = -rows; row <= rows; row++) {
    for (let column = -columns; column <= columns; column++) {
      const [x, y] = [(column + (row % 2 === 0 ? 0 : 0.5)) * step.x, row * step.y];
      const spot = { x: x * cos + y * sin, y: y * cos - x * sin };
      const isSeen = Math.abs(spot.x) < (page.width + around.width) / 2 && Math.abs(spot.y) < (page.height + around.height) / 2;
      if (isSeen) spots.push({ x: page.width / 2 + spot.x, y: page.height / 2 + spot.y });
    }
  }
  return { ...placed, spots };
}
