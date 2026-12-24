import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react';
import { afterPress } from '../press';
import type { Session } from '../session';

/** Boxes with something from the film in them, so undoing what's typed there is undoing the film. */
const inFilm = new WeakSet<Element>();
export const isInFilm = (box: Element): boolean => inFilm.has(box);

/** Where some words stop being different from what was there before. */
function endOfChange(before: string, now: string): number {
  let same = 0;
  while (same < Math.min(before.length, now.length) && before.at(-1 - same) === now.at(-1 - same)) same++;
  return now.length - same;
}

/** Passes on what you type in a box when you pause or leave it, as one step to undo. */
export function usePassedOn<Box extends HTMLInputElement | HTMLTextAreaElement>(
  value: string,
  onChange: (value: string) => void,
  /** The film it's part of, so everything you've typed is passed on before that's saved. */
  session?: Session,
): RefObject<Box | null> {
  const box = useRef<Box>(null);
  const change = useRef(onChange);
  const passedOn = useRef(value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  change.current = onChange;

  // Follows changes made elsewhere, such as Undo, without touching anything you're typing. It can't
  // wait, or on a busy computer it might put back words you've already typed more after.
  useLayoutEffect(() => {
    if (value === passedOn.current) return;
    passedOn.current = value;
    const element = box.current!;
    const end = endOfChange(element.value, value);
    element.value = value;
    // If you're in it, the cursor goes to what's just changed.
    if (document.activeElement === element && element.selectionEnd !== null) element.setSelectionRange(end, end);
  }, [value]);

  useEffect(() => {
    const element = box.current!;
    let startedAt = 0;
    const finish = () => {
      clearTimeout(timer.current);
      startedAt = 0;
      if (element.value === passedOn.current) return;
      passedOn.current = element.value;
      change.current(element.value);
    };
    const wait = () => {
      clearTimeout(timer.current);
      startedAt ||= Date.now();
      // Long bits of typing are passed on every few seconds too, so they're saved as you go.
      timer.current = setTimeout(finish, Math.max(0, Math.min(700, startedAt + 3000 - Date.now())));
    };
    const leave = () => afterPress(finish);
    element.addEventListener('input', wait);
    element.addEventListener('blur', leave);
    session?.unfinished.add(finish);
    if (session) inFilm.add(element);
    return () => {
      element.removeEventListener('input', wait);
      element.removeEventListener('blur', leave);
      session?.unfinished.delete(finish);
      finish();
    };
  }, [session]);

  return box;
}
