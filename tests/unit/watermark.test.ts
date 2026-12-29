import { describe, expect, test } from 'vitest';
import { contrast, mix } from '../../src/shared/appearance';
import { papers } from '../../src/shared/script/layout';
import { readScript, settingsOf } from '../../src/shared/script/schema';
import {
  blankMark, copiesFor, goesOn, isMark, type Mark, markFromWords, markLooks, markWords, mostOpacity, placeMark, readMark, seenOpacity, type Watermark,
  withLook, withName,
} from '../../src/shared/script/watermark';
import { drawMark } from '../../src/renderer/export/mark';
import { script } from '../helpers/script';

const design = (words: string[], more: Partial<Watermark> = {}): Watermark => ({
  ...blankMark, lines: words.map((text) => ({ ...blankMark.lines[0]!, text })), ...more,
});
const paper = papers.a4;

describe('reading a saved one', () => {
  test('the words a watermark used to be still look the same', () => {
    expect(markFromWords('  ')).toBeNull();
    const short = markFromWords('DRAFT')!;
    expect(short.lines).toEqual([{ text: 'DRAFT', font: 'courier', weight: 'bold', size: 130, spacing: 0 }]);
    // Longer ones were smaller, to fit across the page.
    expect(markFromWords('A MUCH LONGER WATERMARK')!.lines[0]!.size).toBeLessThan(60);
    const older = script([['action', 'Rain.']]).toJSON();
    older.attrs.watermark = 'DRAFT';
    expect(settingsOf(readScript(older)).watermark).toEqual(short);
    older.attrs.watermark = '';
    expect(settingsOf(readScript(older)).watermark).toBeNull();
  });

  test('anything that doesn’t make sense goes back to normal', () => {
    const odd = {
      lines: [{ text: 'ONE', size: 9000, font: 'wingdings', weight: 'bold', spacing: 'wide' }, { text: 4 }, null],
      nameLine: 'big', logo: { picture: '' }, colour: 'red', opacity: -3, angle: 400, leading: null, across: 'up', gap: 0, isRepeated: 'yes',
    };
    expect(readMark(odd)).toEqual({
      ...blankMark, lines: [{ text: 'ONE', font: 'inter', weight: 'bold', size: 300, spacing: 0 }], opacity: 0.01, angle: 90, gap: 10,
    });
    expect(readMark(null)).toBeNull();
    // A font without that weight uses the nearest one it has.
    expect(readMark({ lines: [{ text: 'A', font: 'courier', weight: 'heavy' }, { text: 'B', font: 'garamond', weight: 'light' }] })!.lines.map(({ weight }) => weight)).toEqual([
      'bold', 'regular',
    ]);
    const good = design(['ONE', 'TWO'], { across: 'left', logo: { picture: 'pictures/a.png', width: 100, shape: 0.5, isBelow: true } });
    expect(readMark(JSON.parse(JSON.stringify(good)))).toEqual(good);
  });

  test('knows when there’s nothing to see', () => {
    expect(isMark(null)).toBe(false);
    expect(isMark(design(['', '  ']))).toBe(false);
    expect(isMark(design(['', ' Two ']))).toBe(true);
    expect(markWords(design(['One ', '', 'Two']))).toBe('One Two');
    expect(withName(design(['One', '']), 'Ana').lines.map(({ text, size }) => [text, size])).toEqual([['One', 90], ['Ana', 36]]);
    expect(withName(null, 'Ana').lines).toHaveLength(1);
  });
});

test('is always on the script, and only on other pages if you’d like it to be', () => {
  const on = (more: Partial<Watermark>) => (['script', 'title page', undefined] as const).map((from) => goesOn(design(['ONE'], more), { from }));
  expect(on({})).toEqual([true, false, false]);
  expect(on({ onTitlePage: true })).toEqual([true, true, false]);
  expect(on({ onOthers: true })).toEqual([true, false, true]);
});

test('nobody gets two copies, and blank rows don’t count', () => {
  expect(copiesFor([' Ana ', '', 'Sam', 'Ana', '  '])).toEqual(['Ana', 'Sam']);
});

test('a look changes how it’s set out, and never what it says', () => {
  const mine = { ...design(['ONE', 'TWO'], { onOthers: true, logo: { picture: 'pictures/a.png', width: 100, shape: 0.5, isBelow: true } }) };
  mine.lines[1]!.size = 45;
  for (const look of markLooks) {
    const now = withLook(mine, look);
    expect(now.lines.map(({ text }) => text)).toEqual(['ONE', 'TWO']);
    expect([now.lines[0]!.size, now.lines[1]!.size]).toEqual([look.size, Math.max(8, look.size / 2)]);
    expect([now.onOthers, now.logo]).toEqual([true, mine.logo]);
    // Every look is one that can be saved and opened again just as it was.
    expect(readMark(JSON.parse(JSON.stringify(now)))).toEqual(now);
  }
  expect(withLook(blankMark, markLooks[0]!).lines[0]!.text).toBe('');
});

test('black words on top of it always stand out', () => {
  for (const colour of ['#000000', '#c03030', '#1040ff', '#f0d020', '#ffffff']) {
    const strongest = mostOpacity({ colour, logo: null });
    expect(contrast('#000000', mix(colour, '#ffffff', strongest))).toBeGreaterThan(10);
    expect(seenOpacity(design(['A'], { colour, opacity: 1 }))).toBe(strongest);
  }
  expect(mostOpacity({ colour: '#000000', logo: null })).toBeCloseTo(0.26, 2);
  expect(mostOpacity({ colour: '#ffff90', logo: null })).toBe(1);
  // A logo can be any colour, so it can't be as strong.
  expect(mostOpacity({ colour: '#ffff90', logo: { picture: 'a', width: 1, shape: 1, isBelow: false } })).toBeCloseTo(0.26, 2);
});

describe('where it goes', () => {
  const mark: Mark = { width: 300, height: 100, paths: [], logo: null };
  const place = (more: Partial<Watermark>, size: Partial<Mark> = {}) =>
    placeMark({ mark: { ...mark, ...size }, design: design(['A'], more) }, paper);

  test('in the middle, or against any side', () => {
    expect(place({ angle: 0 })).toMatchObject({ scale: 1, spots: [{ x: paper.width / 2, y: paper.height / 2 }] });
    expect(place({ angle: 0, across: 'left', down: 'top' }).spots).toEqual([{ x: 36 + 150, y: 36 + 50 }]);
    expect(place({ angle: 0, across: 'right', down: 'bottom' }).spots).toEqual([{ x: paper.width - 186, y: paper.height - 86 }]);
    // On its side it takes up less room across the page.
    expect(place({ angle: 90, across: 'left' }).spots[0]!.x).toBeCloseTo(36 + 50);
  });

  test('one that’s too big gets smaller instead of being cut off', () => {
    const { scale } = place({ angle: 0 }, { width: 2000 });
    expect(scale * 2000).toBeCloseTo(paper.width - 72);
    const tall = place({ angle: 90 }, { width: 2000 });
    expect(tall.scale * 2000).toBeCloseTo(paper.height - 72);
    for (const angle of [-60, 30, 55]) {
      const { scale, spots } = place({ angle, down: 'top', across: 'right' }, { width: 1500, height: 400 });
      const turn = (angle * Math.PI) / 180;
      const corners = [[-750, -200], [750, -200], [750, 200], [-750, 200]].map(([x, y]) => [
        spots[0]!.x + scale * (x! * Math.cos(turn) + y! * Math.sin(turn)), spots[0]!.y + scale * (y! * Math.cos(turn) - x! * Math.sin(turn)),
      ]);
      expect(Math.min(...corners.map(([x]) => x!))).toBeGreaterThanOrEqual(35.9);
      expect(Math.max(...corners.map(([x]) => x!))).toBeLessThanOrEqual(paper.width - 35.9);
      expect(Math.min(...corners.map(([, y]) => y!))).toBeGreaterThanOrEqual(35.9);
    }
  });

  test('repeated, they cover the page and keep the gap between them', () => {
    for (const angle of [0, 35, -80]) {
      const { spots } = place({ angle, isRepeated: true, gap: 40 }, { width: 120, height: 30 });
      expect(spots.length).toBeGreaterThan(20);
      expect(spots.length).toBeLessThan(80);
      const turn = (angle * Math.PI) / 180;
      const turned = spots.map(({ x, y }) => ({ x: x * Math.cos(turn) - y * Math.sin(turn), y: x * Math.sin(turn) + y * Math.cos(turn) }));
      for (const [index, one] of turned.entries()) {
        for (const other of turned.slice(index + 1)) {
          expect(Math.abs(one.x - other.x) >= 159.9 || Math.abs(one.y - other.y) >= 69.9).toBe(true);
        }
      }
      // No corner of the page is left out.
      for (const corner of [{ x: 0, y: 0 }, { x: paper.width, y: 0 }, { x: 0, y: paper.height }, { x: paper.width, y: paper.height }]) {
        expect(Math.min(...spots.map(({ x, y }) => Math.hypot(x - corner.x, y - corner.y)))).toBeLessThan(150);
      }
    }
    // However small it is, there's never a ridiculous number of them.
    expect(place({ isRepeated: true, gap: 10 }, { width: 5, height: 5 }).spots.length).toBeLessThan(1500);
  });
});

describe('drawing it', () => {
  test('every line is centred, with its own size', async () => {
    const lines = [
      { ...blankMark.lines[0]!, text: 'HARBOUR', size: 100 },
      { ...blankMark.lines[0]!, text: 'LIGHTS', size: 50, font: 'cinzel' as const, spacing: 0.2 },
    ];
    const { mark, missing } = await drawMark({ ...blankMark, lines });
    expect(missing).toEqual([]);
    expect(mark.paths).toHaveLength(2);
    // Capitals are about 0.7 of their size, and there's a line's space between.
    expect(mark.height).toBeGreaterThan(70 + 35);
    expect(mark.height).toBeLessThan(150);
    expect(mark.width).toBeGreaterThan(400);
    expect(mark.width).toBeLessThan(560);
    const [first, second] = mark.paths;
    expect(first!.d).toMatch(/^M[-\d.]/);
    expect(first!.fill).toBe('#000000');
    expect(first!.x).toBeLessThan(second!.x!);
    expect(first!.y).toBeLessThan(second!.y!);
  });

  test('letters can be spread out, and lines can line up at a side', async () => {
    const plain = await drawMark(design(['OFFICE']));
    const spread = await drawMark(design(['OFFICE'].map(String), { lines: [{ ...blankMark.lines[0]!, text: 'OFFICE', spacing: 0.5 }] }));
    expect(spread.mark.width - plain.mark.width).toBeCloseTo(5 * 0.5 * 90, -1);
    const left = await drawMark(design(['ONE LONG LINE', 'I'], { across: 'left' }));
    const right = await drawMark(design(['ONE LONG LINE', 'I'], { across: 'right' }));
    expect(left.mark.paths[1]!.x).toBeLessThan(-left.mark.width / 2 + 1);
    expect(right.mark.paths[1]!.x).toBeGreaterThan(right.mark.width / 2 - 60);
  });

  test('a logo goes over or under the words', async () => {
    const logo = { picture: 'pictures/a.png', width: 200, shape: 0.5, isBelow: false };
    const alone = await drawMark(design([''], { logo }));
    expect(alone.mark).toEqual({ width: 200, height: 100, paths: [], logo: { data: 'pictures/a.png', x: -100, y: -50, width: 200, height: 100 } });
    const over = await drawMark(design(['WORDS'], { logo }));
    expect(over.mark.logo!.y).toBeCloseTo(-over.mark.height / 2);
    expect(over.mark.height).toBeGreaterThan(100 + 60 + 20);
    const under = await drawMark(design(['WORDS'], { logo: { ...logo, isBelow: true } }));
    expect(under.mark.logo!.y).toBeCloseTo(under.mark.height / 2 - 100);
  });

  test('another font helps with letters the one you chose hasn’t got', async () => {
    const { mark, missing } = await drawMark(design([''], { lines: [{ ...blankMark.lines[0]!, font: 'cinzel', text: 'Ω DRAFT 🎬️' }] }));
    expect(mark.paths[0]!.d.length).toBeGreaterThan(500);
    expect(missing).toEqual(['🎬']);
    const nothing = await drawMark(design(['🎬']));
    expect(nothing.mark).toEqual({ width: 0, height: 0, paths: [], logo: null });
  });
});
