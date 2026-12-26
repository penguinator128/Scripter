import { useId, useRef, useState } from 'react';
import type { Choice } from '../../shared/script/shot-list';
import { afterPress } from '../press';

/** What "Custom…" says it is. It's never something you could have written. */
const custom = '\u0000custom';
const isSame = (one: string, other: string) => one.trim().toLowerCase() === other.trim().toLowerCase();

/** A drop-down. Custom… lets you write anything you like in it. */
export function ChoiceBox(props: {
  label: string;
  value: string;
  /** `text` is what a choice says in the list, when its value isn't something to read. */
  choices: (Choice & { text?: string })[];
  /** What it says while it's closed, if that isn't the value itself. */
  shown?: string;
  /** Fills a box in a table. The label is only read out, not shown. */
  isCell?: boolean;
  /** Whether something always has to be chosen. */
  isNeeded?: boolean;
  /** Shown in a table's box while it's empty. */
  placeholder?: string;
  onChange: (value: string) => void;
  /** For something you've written yourself. */
  onWrite: (value: string) => void;
}) {
  const { label, value, choices, shown = value, isCell, isNeeded, placeholder, onChange, onWrite } = props;
  const id = useId();
  const [isWriting, setWriting] = useState(false);
  const isCancelled = useRef(false);
  // A table can have thousands of these, so the choices wait until you're about to open one.
  const [isNear, setNear] = useState(!isCell);
  const comeNear = () => setNear(true);

  const known = choices.find((one) => isSame(one.value, value));
  const names = !isCell && <label htmlFor={id}>{label}</label>;
  if (isWriting) {
    return (
      <>
        {names}
        <input
          id={id}
          type="text"
          className={isCell ? 'cell' : undefined}
          aria-label={isCell ? label : undefined}
          placeholder="Write your own"
          defaultValue={known ? '' : shown}
          autoFocus
          onFocus={(event) => event.target.select()}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            isCancelled.current = event.key === 'Escape';
            if (event.key !== 'Enter' && event.key !== 'Escape') return;
            event.stopPropagation();
            event.currentTarget.blur();
          }}
          onBlur={({ target }) => {
            const written = target.value.trim();
            const isNew = !isCancelled.current && written && written !== value;
            afterPress(() => {
              if (isNew) onWrite(written);
              setWriting(false);
            });
          }}
        />
      </>
    );
  }
  const select = (
    <select
      id={id}
      aria-label={isCell ? label : undefined}
      value={known?.value ?? value}
      onPointerEnter={comeNear}
      onPointerDown={comeNear}
      onFocus={comeNear}
      onChange={({ target }) => {
        isCancelled.current = false;
        if (target.value === custom) setWriting(true);
        else onChange(target.value);
      }}
    >
      {!isNeeded && <option value="">{isCell ? '' : '–'}</option>}
      {!known && value && <option value={value}>{shown}</option>}
      {(isNear ? choices : known ? [known] : []).map(({ value, name, text }) => (
        <option key={value} value={value}>
          {text ?? (name ? `${value} – ${name}` : value)}
        </option>
      ))}
      {isNear && <option value={custom}>Custom…</option>}
    </select>
  );
  if (!isCell) {
    return (
      <>
        {names}
        {select}
      </>
    );
  }
  // A table's box shows only the short name, and wraps if it needs to. The drop-down lies over it.
  return (
    <span className="cell choice">
      <span aria-hidden="true" className={shown ? undefined : 'quiet'}>
        {shown || placeholder}
      </span>
      {select}
    </span>
  );
}
