import { useEffect, useId, useLayoutEffect, useRef } from 'react';
import { afterPress } from '../press';
import type { Session } from '../session';

/** A text box that passes on what you typed when you pause or leave it, as one step to undo. */
export function TextBox(props: {
  label?: string;
  /** For a box that's already labelled by something else. */
  id?: string;
  value: string;
  placeholder?: string;
  isShort?: boolean;
  /** How tall a long box is to start with. */
  rows?: number;
  /** Offered as you type in a short box. You can still write anything. */
  choices?: string[];
  /** The label is only read out, and shows inside the box while it's empty. */
  isBare?: boolean;
  /** Fills a box in a table. The label is only read out, not shown. */
  isCell?: boolean;
  isNumber?: boolean;
  /** The film it's part of, so everything you've typed is passed on before that's saved. */
  session?: Session;
  onChange: (value: string) => void;
}) {
  const { label, value, isShort, rows = 4, choices, isBare, isCell, isNumber, session, onChange } = props;
  const placeholder = props.placeholder ?? (isBare ? label : undefined);
  const ownId = useId();
  const id = props.id ?? ownId;
  const box = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const change = useRef(onChange);
  const passedOn = useRef(value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  change.current = onChange;

  // Follows changes made elsewhere, such as Undo, without touching anything you're typing. It can't
  // wait, or on a busy computer it might put back words you've already typed more after.
  useLayoutEffect(() => {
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
    const leave = () => afterPress(finish);
    element.addEventListener('input', wait);
    element.addEventListener('blur', leave);
    session?.unfinished.add(finish);
    return () => {
      element.removeEventListener('input', wait);
      element.removeEventListener('blur', leave);
      session?.unfinished.delete(finish);
      finish();
    };
  }, [session]);

  // The box keeps its own text, so its own Undo works the way it does everywhere else.
  const shared = { ref: box, id, placeholder, defaultValue: value };
  const type = isNumber ? 'number' : 'text';
  if (isCell && isNumber) return <input type={type} step="any" className="cell" aria-label={label} {...shared} />;
  if (isCell) return <textarea className="cell" rows={1} aria-label={label} {...shared} />;
  const list = choices && `${id}-choices`;
  return (
    <>
      {label && !isBare && <label htmlFor={id}>{label}</label>}
      {isShort ? (
        <input type={type} step="any" list={list} aria-label={isBare ? label : undefined} {...shared} />
      ) : (
        <textarea rows={rows} aria-label={isBare ? label : undefined} {...shared} />
      )}
      {choices && (
        <datalist id={list}>
          {choices.map((choice) => (
            <option key={choice} value={choice} />
          ))}
        </datalist>
      )}
    </>
  );
}
