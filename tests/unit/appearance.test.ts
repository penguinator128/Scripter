import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { accents, coloursFor, contrast, desks, type Look, lookOf, palettes } from '../../src/shared/appearance';
import { defaultPreferences } from '../../src/shared/preferences';
import { labelShades } from '../../src/shared/script/label-colours';
import { stickyInk, stickyPalette } from '../../src/shared/script/sticky-colours';

const usual = lookOf(defaultPreferences, true);
const levels = [0, 20, 40, 60, 80, 90, 100];
// The colours offered, and the hardest ones someone could pick for themselves.
const anyAccent = [...accents.map(([colour]) => colour), '#000000', '#ffffff', '#ffff00', '#0000ff'];

/** Every theme at every brightness, then every accent colour at every brightness. */
function* everyLook(): Generator<Look> {
  const choices = [...palettes.map(({ name }) => ({ palette: name })), ...anyAccent.map((accent) => ({ accent }))];
  for (const choice of choices)
    for (const isLight of [true, false])
      for (const level of levels)
        for (const strongContrast of [false, true])
          yield { ...usual, ...choice, isLight, darkness: level, lightness: level, strongContrast };
}

test('words stay easy to read, whatever is chosen', () => {
  const problems: string[] = [];
  for (const look of everyLook()) {
    const colours = coloursFor(look);
    const { window, panel, bar, field, hover } = colours;
    const surfaces = [window, panel, bar, field];
    const check = (name: string, words: string, behind: string[], least: number) => {
      const worst = Math.min(...behind.map((back) => contrast(words, back)));
      const { palette, isLight, darkness, accent } = look;
      if (worst < least) problems.push(`${name} ${worst.toFixed(2)} in ${palette} ${isLight} ${darkness} ${accent}`);
    };
    check('text', colours.text, surfaces, 7);
    check('text on hover', colours.text, [hover, colours.selection], 4.5);
    check('quiet text', colours['quiet-text'], [...surfaces, hover], look.strongContrast ? 7 : 4.5);
    check('a problem', colours.problem, [...surfaces, hover], 4.5);
    check('accent words', colours['accent-text'], [...surfaces, hover], 4.5);
    check('a button', colours['button-text'], [colours.button], 4.5);
    check('the accent', colours.accent, surfaces, 3);
  }
  expect(problems).toEqual([]);
}, 30_000);

test('stronger contrast really is stronger', () => {
  for (const isLight of [true, false]) {
    const [normal, strong] = [false, true].map((strongContrast) => coloursFor({ ...usual, isLight, strongContrast }));
    for (const name of ['quiet-text', 'edge'] as const) {
      expect(contrast(strong![name], strong!.panel)).toBeGreaterThan(contrast(normal![name], normal!.panel));
    }
    expect(contrast(strong!.text, strong!.bar)).toBeGreaterThanOrEqual(12);
  }
});

test('notes and highlights are easy to read, in every colour', () => {
  const [light, dark] = [0, 1] as const;
  // The page and its words, as they are in script-page.css. A dark page can be any shade down to black.
  const pages = [{ pages: ['#fdfdfb'], ink: '#1b1c1e', shade: light }, { pages: ['#2a2b2e', '#000000'], ink: '#dfe0e2', shade: dark }];
  for (const [colour, { paper, line, highlight }] of Object.entries(stickyPalette)) {
    for (const { pages: backs, ink, shade } of pages) {
      expect(contrast(stickyInk[shade], paper[shade]), `writing on a ${colour} note`).toBeGreaterThanOrEqual(7);
      expect(contrast(ink, highlight[shade]), `words highlighted ${colour}`).toBeGreaterThanOrEqual(5);
      for (const page of backs) expect(contrast(line[shade], page), `a ${colour} arrow`).toBeGreaterThanOrEqual(3);
    }
  }
});

test('words around the page stay readable on any colour', () => {
  for (const isLight of [true, false]) {
    for (const [desk] of [...desks, ['#7f7f7f'], ['#ff0000']]) {
      const colours = coloursFor({ ...usual, isLight, desk: desk! });
      expect(colours.desk).toBe(desk);
      expect(contrast(colours['desk-text'], desk!)).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test('the darkest dark is completely black, and the lightest light completely white', () => {
  const black = coloursFor({ ...usual, darkness: 100, palette: 'Plum' });
  const white = coloursFor({ ...usual, isLight: true, lightness: 100, palette: 'Plum' });
  for (const name of ['window', 'panel', 'bar', 'desk', 'field'] as const) {
    expect(black[name]).toBe('#000000');
    expect(white[name]).toBe('#ffffff');
  }
  // Things still have edges, so you can see where they start.
  expect(contrast(black.divider, black.panel)).toBeGreaterThan(1.2);
  expect(contrast(white.divider, white.panel)).toBeGreaterThan(1.2);
});

test('a page the same colour as the desk keeps an edge', () => {
  expect(coloursFor(usual)['page-edge']).toBe('transparent');
  expect(coloursFor({ ...usual, desk: '#ffffff' })['page-edge']).not.toBe('transparent');
  expect(coloursFor({ ...usual, desk: '#000000', darkPage: true, darkness: 100 })['page-edge']).not.toBe('transparent');
});

test('starts with the look Scripter has always had', () => {
  expect(coloursFor(usual)).toMatchObject({ window: '#1c1c1c', panel: '#262626', bar: '#2f2f2f', desk: '#535353' });
});

test('matching the computer follows it', () => {
  const preferences = { ...defaultPreferences, theme: 'auto' as const };
  expect(lookOf(preferences, true).isLight).toBe(false);
  expect(lookOf(preferences, false).isLight).toBe(true);
  expect(lookOf({ ...preferences, theme: 'light' }, true).isLight).toBe(true);
});

test('labels are the same colours on paper as they are on screen', () => {
  const styles = readFileSync('src/renderer/styles.css', 'utf8');
  const onScreen = [...styles.matchAll(/^\[data-label='(\w+)'\] \{\s+--label: (#\w+);/gm)].map(([, name, colour]) => [name, colour]);
  expect(Object.fromEntries(onScreen)).toEqual(labelShades);
});
