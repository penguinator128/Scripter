import { type ReactNode, useEffect, useRef } from 'react';
import type { Question } from '../app';

interface DialogProps {
  title: string;
  className?: string;
  onClose: () => void;
  children: ReactNode;
}

/** The browser's own dialog, which keeps the keyboard inside it and closes with Escape. */
export function Dialog({ title, className = '', onClose, children }: DialogProps) {
  const element = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!element.current?.open) element.current?.showModal();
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
        <button className="main" onClick={props.onClose} autoFocus>
          OK
        </button>
      </footer>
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
            <button key={value} className={isUsual ? 'main' : undefined} onClick={() => answer(value)} autoFocus={isUsual}>
              {name}
            </button>
          );
        })}
      </footer>
    </Dialog>
  );
}
