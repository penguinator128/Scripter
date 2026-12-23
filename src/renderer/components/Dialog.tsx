import { type ReactNode, useEffect, useRef } from 'react';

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

export function SaveProblemDialog(props: {
  text: string;
  onAnswer: (choice: 'save-as' | 'leave' | 'stay') => void;
}) {
  return (
    <Dialog title="Your project couldn’t be saved" className="small" onClose={() => props.onAnswer('stay')}>
      <p>{props.text}</p>
      <footer>
        <button onClick={() => props.onAnswer('leave')}>Close Anyway</button>
        <button onClick={() => props.onAnswer('stay')}>Go Back</button>
        <button className="main" onClick={() => props.onAnswer('save-as')} autoFocus>
          Save As…
        </button>
      </footer>
    </Dialog>
  );
}
