import { useId } from 'react';
import type { Session } from '../session';
import { usePassedOn } from './passed-on';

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
  /** The film it's part of, so nothing you've typed is left out when that's saved. */
  session?: Session;
  onChange: (value: string) => void;
}) {
  const { label, value, isShort, rows = 4, choices, isBare, isCell, isNumber, session, onChange } = props;
  const placeholder = props.placeholder ?? (isBare ? label : undefined);
  const ownId = useId();
  const id = props.id ?? ownId;
  const box = usePassedOn<HTMLInputElement & HTMLTextAreaElement>(value, onChange, session);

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
