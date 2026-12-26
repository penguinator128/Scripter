import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { ChoiceQuestion, Question, TextQuestion } from '../app';
import { useCloseWithBack } from '../back';
import { opensKeyboard } from '../device';
import { isTextField } from '../field-history';
import { type Store, useStore } from '../store';
import { formatCount } from './format';

interface DialogProps {
  title: string;
  className?: string;
  onClose: () => void;
  children: ReactNode;
}

/** For what has the keyboard when a dialog opens. React's own autoFocus is too early for one, because a closed dialog can't have it. */
export function startsHere(element: HTMLElement | null): void {
  element?.setAttribute('autofocus', '');
  element?.focus();
}

const controls = ':is(button, input, select, textarea):not(:disabled), a[href], [tabindex]';

/** The browser's own dialog, which keeps the keyboard inside it and closes with Escape. */
export function Dialog({ title, className = '', onClose, children }: DialogProps) {
  const element = useRef<HTMLDialogElement>(null);
  useCloseWithBack(onClose);
  useEffect(() => {
    if (element.current!.open) return;
    element.current!.showModal();
    // Left to itself, Chrome can start on a part that only scrolls.
    if (!document.activeElement?.matches(controls)) element.current!.querySelector<HTMLElement>(controls)?.focus();
    // Small windows ask you for something. Everywhere else, the on-screen keyboard would only be in the way.
    if (opensKeyboard() && className !== 'small' && isTextField(document.activeElement)) (document.activeElement as HTMLElement).blur();
  }, []);
  return (
    <dialog
      ref={element}
      className={`dialog ${className}`}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h2>{title}</h2>
      {children}
    </dialog>
  );
}

export function MessageDialog(props: { title: string; text: string; onClose: () => void }) {
  return (
    <Dialog title={props.title} className="small" onClose={props.onClose}>
      <p>{props.text}</p>
      <footer>
        <button className="main" onClick={props.onClose} ref={startsHere}>
          OK
        </button>
      </footer>
    </Dialog>
  );
}

/** How far something slow has got. */
export function ProgressDialog({ title, page, pages, onClose }: { title: string; page: Store<number>; pages: number; onClose: () => void }) {
  const now = useStore(page);
  return (
    <Dialog title={title} className="small" onClose={onClose}>
      <progress value={now} max={pages} aria-label={title} />
      <p className="quiet">
        Page {Math.max(1, now)} of {formatCount(pages, 'page').split(' ')[0]}
      </p>
      <footer>
        <button onClick={onClose}>Stop</button>
      </footer>
    </Dialog>
  );
}

/** Asks you to choose one thing from a list. */
export function ChoiceQuestionDialog({ question }: { question: ChoiceQuestion }) {
  const { title, label, choices, button, answer } = question;
  const [value, setValue] = useState(choices[0]![0]);
  return (
    <Dialog title={title} className="small" onClose={() => answer(null)}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          answer(value);
        }}
      >
        <label className="field">
          {label}
          <select value={value} autoFocus onChange={(event) => setValue(event.target.value)}>
            {choices.map(([one, name]) => (
              <option key={one} value={one}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <footer>
          <button type="button" onClick={() => answer(null)}>
            Cancel
          </button>
          <button className="main">{button}</button>
        </footer>
      </form>
    </Dialog>
  );
}

/** Asks for a few words. Enter accepts them. */
export function TextQuestionDialog({ question }: { question: TextQuestion }) {
  const { title, label, value, button, answer } = question;
  const [text, setText] = useState(value);
  return (
    <Dialog title={title} className="small" onClose={() => answer(null)}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          answer(text);
        }}
      >
        <label className="field">
          {label}
          <input
            type="text"
            value={text}
            autoFocus
            onFocus={(event) => event.target.select()}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <footer>
          <button type="button" onClick={() => answer(null)}>
            Cancel
          </button>
          <button className="main" disabled={!text.trim()}>
            {button}
          </button>
        </footer>
      </form>
    </Dialog>
  );
}

/** Asks you to choose. The last button is the usual answer. */
export function QuestionDialog({ question }: { question: Question }) {
  const { title, text, choices, onCancel, answer } = question;
  return (
    <Dialog title={title} className="small" onClose={() => answer(onCancel)}>
      <p>{text}</p>
      <footer>
        {choices.map(([value, name], index) => {
          const isUsual = index === choices.length - 1;
          return (
            <button key={value} className={isUsual ? 'main' : undefined} onClick={() => answer(value)} ref={isUsual ? startsHere : undefined}>
              {name}
            </button>
          );
        })}
      </footer>
    </Dialog>
  );
}
