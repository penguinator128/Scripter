/** How many pixels an eighth of a page takes on the outline. Null shows it all, unless it'd be too small to read. */
export type OutlineZoom = number | 'fit' | null;

const [smallest, biggest] = [0.4, 40];
/** Any smaller than this and most scenes are too narrow to tell apart. */
const readable = 3;
/** A very short script isn't stretched right across the window. */
const usualBiggest = 18;

/** The size to draw it at in this much room. */
export function sizeOf(zoom: OutlineZoom, room: number, length: number): number {
  if (typeof zoom === 'number') return Math.min(biggest, Math.max(smallest, zoom));
  const all = Math.min(usualBiggest, Math.max(smallest, room / Math.max(1, length)));
  return zoom === 'fit' ? all : Math.max(readable, all);
}

/** How many pages apart the numbers along the top are, so they've always got room. */
export const rulerStep = (size: number) => [1, 2, 5, 10, 20, 50].find((pages) => pages * 8 * size >= 34) ?? 100;
