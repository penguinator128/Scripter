import type { CSSProperties } from 'react';
import { type ListedSticky, shorten, type StickyColour, stickyColours } from '../../shared/script/stickies';
import { stickyPalette } from '../../shared/script/sticky-colours';
import { stickyColourNames } from '../stickies';

/** The colours a note can be. */
export function StickySwatches({ colour, onChoose }: { colour: StickyColour; onChoose: (colour: StickyColour) => void }) {
  return stickyColours.map((one) => (
    <button
      key={one}
      type="button"
      className="sticky-swatch"
      style={{ '--swatch': stickyPalette[one].paper[0], '--swatch-edge': stickyPalette[one].line[0] } as CSSProperties}
      aria-label={stickyColourNames[one]}
      aria-pressed={one === colour}
      data-tip={stickyColourNames[one]}
      onClick={() => onChoose(one)}
    />
  ));
}

/** What an arrow points at, in a few words. */
export function pointsAt({ arrow, place, isOmitted }: ListedSticky['arrows'][number], most?: number): string {
  if (place) return `“${shorten(place.text, most)}”`;
  if (isOmitted) return 'In a scene you’ve omitted';
  return arrow.lost ? `Not attached. It was “${shorten(arrow.lost, most)}”` : 'Not attached';
}
