import type { RevisionColour } from './schema';

/** Pale enough to read black text on. Used for the page itself, on screen and in the PDF. */
export const paperColours: Record<RevisionColour, string> = {
  white: '#ffffff',
  blue: '#d3e6f8',
  pink: '#f9d6e0',
  yellow: '#fbf4b8',
  green: '#d5ecd0',
  goldenrod: '#f6dd9a',
  buff: '#f2e3c8',
  salmon: '#f9cdbd',
  cherry: '#f3b9c2',
};
