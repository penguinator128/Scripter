import { type RefObject, useEffect, useRef } from 'react';

/** Two fingers on something. */
export interface Pinch {
  /** How much further apart they are than when they landed. 2 is twice as far. */
  scale: number;
  /** Halfway between them, in the window. */
  x: number;
  y: number;
}

interface Hands {
  start?: (first: Pinch) => void;
  move: (now: Pinch, first: Pinch) => void;
  end?: () => void;
}

/** Follows two fingers spreading out or closing in, so they zoom this instead of the whole website. */
export function usePinch(holder: RefObject<HTMLElement | null>, hands: Hands): void {
  const latest = useRef(hands);
  useEffect(() => void (latest.current = hands));
  useEffect(() => {
    const element = holder.current!;
    let first: Pinch | null = null;
    let apart = 1;
    const read = ({ touches }: TouchEvent): Pinch & { apart: number } => {
      const [one, other] = [touches[0]!, touches[1]!];
      const distance = Math.max(1, Math.hypot(one.clientX - other.clientX, one.clientY - other.clientY));
      return { apart: distance, scale: distance / apart, x: (one.clientX + other.clientX) / 2, y: (one.clientY + other.clientY) / 2 };
    };
    const land = (event: TouchEvent) => {
      if (first || event.touches.length !== 2) return;
      event.preventDefault();
      apart = read(event).apart;
      first = { ...read(event), scale: 1 };
      // Whatever the first finger had started moving goes back to where it was.
      element.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }));
      latest.current.start?.(first);
    };
    const move = (event: TouchEvent) => {
      if (!first || event.touches.length < 2) return;
      event.preventDefault();
      latest.current.move(read(event), first);
    };
    const lift = (event: TouchEvent) => {
      if (!first || event.touches.length > 1) return;
      first = null;
      latest.current.end?.();
    };
    // React's own touch events can't stop the website from zooming.
    element.addEventListener('touchstart', land, { passive: false });
    element.addEventListener('touchmove', move, { passive: false });
    element.addEventListener('touchend', lift);
    element.addEventListener('touchcancel', lift);
    return () => {
      element.removeEventListener('touchstart', land);
      element.removeEventListener('touchmove', move);
      element.removeEventListener('touchend', lift);
      element.removeEventListener('touchcancel', lift);
    };
  }, [holder]);
}
