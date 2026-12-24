import { memo, type ReactNode } from 'react';
import type { LabelColour } from '../../../shared/script/schema';

/** One act, scene or beat on the outline, as long as it is in the story. */
export const Block = memo(function Block(props: {
  /** Its ID in the story. A beat that's written goes by its scene's. */
  step: string;
  colour: LabelColour | null;
  /** What's different about it right now, as class names. */
  look: string;
  name: string;
  hint?: string;
  left: number;
  width: number;
  /** How far it's been dragged so far. */
  shift: number;
  /** How much of its page goal's been written, from 0 to 1. */
  done?: number;
  /** Which end of it you can drag. */
  grip?: 'start' | 'goal';
  children?: ReactNode;
}) {
  const { step, colour, look, name, hint, left, width, shift, done, grip, children } = props;
  return (
    <div
      className={`block ${look}`}
      data-step={step}
      data-label={colour ?? undefined}
      role="button"
      tabIndex={0}
      aria-label={name}
      data-tip={name}
      data-tip-hint={hint || undefined}
      style={{ left, width: Math.max(3, width - 1), translate: shift ? `${shift}px` : undefined }}
    >
      {width > 14 && <span className="block-words">{children}</span>}
      {done !== undefined && <span className="block-done" style={{ width: `${done * 100}%` }} />}
      {grip && <span className={`block-grip ${grip}`} data-grip={grip} />}
    </div>
  );
});
