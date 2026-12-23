import { useEffect, useLayoutEffect, useRef } from 'react';

export interface MenuChoice {
  name: string;
  run: () => void;
  separate?: boolean;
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
    element.current!.focus();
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

  const move = (step: number) => {
    const buttons = [...element.current!.querySelectorAll('button')];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[index < 0 ? (step > 0 ? 0 : buttons.length - 1) : (index + step + buttons.length) % buttons.length]?.focus();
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
        else return;
        event.preventDefault();
      }}
    >
      {message && <p>{message}</p>}
      {choices.map(({ name, run, separate }, index) => (
        <button
          // Never reused for another choice, so a click can't land on something that's just appeared.
          key={`${name} ${choices.slice(0, index).filter((other) => other.name === name).length}`}
          role="menuitem"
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
