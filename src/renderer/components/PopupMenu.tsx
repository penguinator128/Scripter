import { useEffect, useLayoutEffect, useRef } from 'react';

export interface MenuChoice {
  name: string;
  run: () => void;
  separate?: boolean;
  /** Given for choices that can be on or off. */
  isTicked?: boolean;
}

/** A small menu at a point in the window. Arrow keys move, Escape or a click elsewhere closes it. */
export function PopupMenu(props: {
  label: string;
  x: number;
  y: number;
  choices: MenuChoice[];
  message?: string;
  onClose: () => void;
}) {
  const { label, x, y, choices, message, onClose } = props;
  const element = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const menu = element.current!;
    const { width, height } = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(4, Math.min(x, innerWidth - width - 4))}px`;
    menu.style.top = `${Math.max(4, Math.min(y, innerHeight - height - 4))}px`;
  }, [x, y, choices.length]);

  useEffect(() => {
    (element.current!.querySelector<HTMLElement>('[aria-checked=true]') ?? element.current!).focus();
    const closeOutside = (event: Event) => {
      if (!element.current?.contains(event.target as Node)) onClose();
    };
    document.addEventListener('pointerdown', closeOutside);
    window.addEventListener('blur', onClose);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose]);

  const move = (step: number, canStop = (_button: HTMLButtonElement) => true) => {
    const buttons = [...element.current!.querySelectorAll('button')];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const start = index < 0 && step < 0 ? 0 : index;
    for (let away = 1; away <= buttons.length; away++) {
      const button = buttons[(start + step * away + buttons.length * 2) % buttons.length]!;
      if (canStop(button)) return button.focus();
    }
  };

  return (
    <div
      ref={element}
      className="popup-menu"
      role="menu"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === 'Escape' || event.key === 'Tab') onClose();
        else if (event.key === 'ArrowDown') move(1);
        else if (event.key === 'ArrowUp') move(-1);
        else if (/^[a-z0-9]$/i.test(event.key) && !event.metaKey && !event.ctrlKey && !event.altKey) {
          // Typing a letter jumps to the next choice that starts with it.
          move(1, ({ textContent }) => textContent.toLowerCase().startsWith(event.key.toLowerCase()));
        }
        else return;
        event.preventDefault();
      }}
    >
      {message && <p>{message}</p>}
      {choices.map(({ name, run, separate, isTicked }, index) => (
        <button
          // Never reused for another choice, so a click can't land on something that's just appeared.
          key={`${name} ${choices.slice(0, index).filter((other) => other.name === name).length}`}
          role={isTicked === undefined ? 'menuitem' : 'menuitemradio'}
          aria-checked={isTicked}
          className={separate ? 'separate' : undefined}
          onClick={() => {
            onClose();
            run();
          }}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
