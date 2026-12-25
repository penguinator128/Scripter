import type { CSSProperties } from 'react';
import { type StickyColour, stickyColours } from '../../shared/script/stickies';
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
