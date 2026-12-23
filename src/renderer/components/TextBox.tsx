import { useEffect, useId, useRef } from 'react';
import type { Session } from '../session';

/** A text box that passes on what you typed when you pause or leave it, as one step to undo. */
export function TextBox(props: {
  label: string;
  value: string;
  placeholder?: string;
  isShort?: boolean;
  /** Fills a box in a table. The label is only read out, not shown. */
  isCell?: boolean;
  session: Session;
  onChange: (value: string) => void;
}) {
  const { label, value, placeholder, isShort, isCell, session, onChange } = props;
  const id = useId();
  const box = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const change = useRef(onChange);
  const passedOn = useRef(value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  change.current = onChange;

  // Follows changes made elsewhere, such as Undo, without touching anything you're typing.
  useEffect(() => {
    if (value === passedOn.current) return;
    passedOn.current = value;
    box.current!.value = value;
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
    element.addEventListener('input', wait);
    element.addEventListener('blur', finish);
    session.unfinished.add(finish);
    return () => {
      element.removeEventListener('input', wait);
      element.removeEventListener('blur', finish);
      session.unfinished.delete(finish);
      finish();
    };
  }, [session]);

  // The box keeps its own text, so its own Undo works the way it does everywhere else.
  const shared = { ref: box, id, placeholder, defaultValue: value };
  if (isCell) return <textarea className="cell" rows={1} aria-label={label} {...shared} />;
  return (
    <>
      <label htmlFor={id}>{label}</label>
      {isShort ? <input type="text" {...shared} /> : <textarea rows={4} {...shared} />}
    </>
  );
}
