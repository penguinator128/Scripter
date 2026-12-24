import type { StickyColour } from './stickies';

/** What each colour looks like on a light page, then on a dark one. */
interface Shades {
  /** As a dot in a list or a menu, light or dark. */
  dot: string;
  /** The note itself. */
  paper: [light: string, dark: string];
  /** Its arrows, which need to stand out on the page. */
  line: [light: string, dark: string];
  /** Behind words that are highlighted. */
  highlight: [light: string, dark: string];
}

export const stickyPalette: Record<StickyColour, Shades> = {
  yellow: { dot: '#e3b41f', paper: ['#fdf2b3', '#574a1b'], line: ['#b88a00', '#dfbb4f'], highlight: ['#fdea83', '#67571a'] },
  orange: { dot: '#ec8f3f', paper: ['#ffdfbd', '#5d3f22'], line: ['#d3721a', '#ec9f56'], highlight: ['#ffd19c', '#6e4a24'] },
  pink: { dot: '#e76a93', paper: ['#fcd8e2', '#5a3141'], line: ['#cf4676', '#ee84a8'], highlight: ['#fac2d3', '#6b374c'] },
  purple: { dot: '#a07ae0', paper: ['#e7dcfb', '#44375f'], line: ['#8455d0', '#b595f1'], highlight: ['#dac9f9', '#51417a'] },
  blue: { dot: '#5596e8', paper: ['#d4e6fc', '#2b415f'], line: ['#2f74cf', '#70a9f3'], highlight: ['#bedafb', '#2f4e76'] },
  green: { dot: '#55b06a', paper: ['#d4f0d8', '#294930'], line: ['#36914a', '#70c586'], highlight: ['#bfe9c6', '#2c5a38'] },
};

/** What a note's written in. */
export const stickyInk: [light: string, dark: string] = ['#2a2b2f', '#f1efe9'];

/** The colours for everything on a page. script-page.css uses them by these names. */
export function stickyVariables(isDark: boolean): Record<string, string> {
  const shade = isDark ? 1 : 0;
  return {
    '--sticky-ink': stickyInk[shade],
    ...Object.fromEntries(
      Object.entries(stickyPalette).flatMap(([colour, { dot: _dot, ...shades }]) =>
        Object.entries(shades).map(([part, both]) => [`--${colour}-${part}`, both[shade]]),
      ),
    ),
  };
}
