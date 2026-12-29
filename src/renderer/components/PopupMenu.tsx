import { Fragment, type KeyboardEvent, type MouseEvent, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { LabelColour } from '../../shared/script/schema';
import { useCloseWithBack } from '../back';
import { covered, device, isKeyboardUp } from '../device';
import { useStore } from '../store';
import { Icon, type IconName } from './Icon';
import { Portrait } from './Portrait';

export interface MenuChoice {
  name: string;
  /** Short words on the right, such as MS beside "Medium shot". */
  detail?: string;
  /** A dot of colour beside it, such as a category's. */
  colour?: string;
  /** The same, in one of the label colours. Null keeps its space, so names still line up. */
  label?: LabelColour | null;
  /** Somebody's picture beside it. Blank shows an outline. */
  picture?: string;
  icon?: IconName;
  /** What it does, or the smaller menu it opens beside it. */
  run?: () => void;
  choices?: MenuChoice[];
  /** What the smaller menu says at the top. */
  message?: string;
  separate?: boolean;
  /** Given for choices that can be on or off. */
  isTicked?: boolean;
  /** Shown, but there's nothing for it to do right now. */
  isOff?: boolean;
}

/** Where a menu goes in the window, and the button it hangs from when there is one. */
export interface MenuPlace {
  x: number;
  y: number;
  from?: Element;
}

/** For a menu that hangs from what you pressed. */
export function under({ currentTarget }: { currentTarget: Element }): MenuPlace {
  const { left, bottom } = currentTarget.getBoundingClientRect();
  return { x: left, y: bottom + 2, from: currentTarget };
}

/**
 * A small menu at a point in the window. Arrow keys move, Escape or a click elsewhere closes it. On a
 * phone it comes up from the bottom instead, and a smaller menu takes the place of the one it's in.
 */
export function PopupMenu(props: MenuPlace & {
  label: string;
  /** Whether it goes above that point instead of under it. */
  isAbove?: boolean;
  choices: MenuChoice[];
  message?: string;
  onClose: () => void;
}) {
  const { x, y, from, isAbove, onClose, ...list } = props;
  const { isPhone } = useStore(device);
  const element = useRef<HTMLDivElement>(null);
  useCloseWithBack(isPhone ? onClose : null);

  useLayoutEffect(() => {
    const menu = element.current!;
    const { width, height } = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(4, Math.min(x, innerWidth - width - 4))}px`;
    menu.style.top = `${Math.max(4, Math.min(isAbove ? y - height : y, innerHeight - height - 4))}px`;
  }, [x, y, isAbove, props.choices.length]);

  useEffect(() => {
    const closeOutside = ({ target }: Event) => {
      if (element.current?.contains(target as Node) || from?.contains(target as Node)) return;
      if (!(target as Element).closest('.menu-shade')) onClose();
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('dragstart', onClose);
    window.addEventListener('blur', onClose);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('dragstart', onClose);
      window.removeEventListener('blur', onClose);
    };
  }, [from, onClose]);

  // The button it hangs from stays lit, and pressing that again puts the menu away.
  useEffect(() => {
    if (!from) return;
    const putAway = (event: Event) => {
      event.stopPropagation();
      onClose();
    };
    from.setAttribute('aria-expanded', 'true');
    from.addEventListener('click', putAway, true);
    return () => {
      from.removeAttribute('aria-expanded');
      from.removeEventListener('click', putAway, true);
    };
  }, [from, onClose]);

  return (
    <>
      {/* On a phone, a tap beside the menu only puts it away. */}
      {isPhone && <div className="menu-shade" onMouseDown={keepKeyboard} onClick={onClose} />}
      <MenuPart {...list} element={element} isFocused onClose={onClose} />
    </>
  );
}

/** Resting on a choice this long opens its smaller menu, so crossing one on the way to another doesn't. */
const restTime = 120;

interface PartProps {
  label: string;
  choices: MenuChoice[];
  message?: string;
  element: RefObject<HTMLDivElement | null>;
  /** Whether the keyboard starts here, and if it's on the first choice straight away. */
  isFocused: boolean | 'first';
  /** Closes the whole menu. */
  onClose: () => void;
  /** Goes back to the menu this one came from. */
  onBack?: () => void;
}

function MenuPart({ label, choices, message, element, isFocused, onClose, onBack }: PartProps) {
  const { isPhone } = useStore(device);
  const [open, setOpen] = useState<{ index: number; isFocused: boolean | 'first' } | null>(null);
  const resting = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(resting.current), []);
  useEffect(() => {
    // While you're typing on the screen, the cursor stays where it is. Moving it would put the keyboard away.
    if (!isFocused || isKeyboardUp(covered.value)) return;
    const before = document.activeElement as HTMLElement | null;
    const start = element.current!.querySelector<HTMLElement>(':scope > [aria-checked=true]') ?? (isFocused === 'first' && buttons()[0]);
    (start || element.current!).focus();
    // Once it's gone you can carry on typing where you were, unless what you chose has moved you somewhere else.
    return () => {
      if (document.activeElement === document.body && before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [element, isFocused]);

  const buttons = () => [...element.current!.querySelectorAll<HTMLButtonElement>(':scope > button:enabled')];
  const move = (step: number, canStop = (_button: HTMLButtonElement) => true) => {
    const all = buttons();
    const index = all.indexOf(document.activeElement as HTMLButtonElement);
    const start = index < 0 && step < 0 ? 0 : index;
    for (let away = 1; away <= all.length; away++) {
      const button = all[(start + step * away + all.length * 2) % all.length]!;
      if (canStop(button)) return button.focus();
    }
  };
  const press = (event: KeyboardEvent) => {
    const { key } = event;
    const focused = document.activeElement as HTMLElement;
    if (key === 'Tab' || (key === 'Escape' && !onBack)) onClose();
    else if ((key === 'Escape' || key === 'ArrowLeft') && onBack) onBack();
    else if (key === 'ArrowDown') move(1);
    else if (key === 'ArrowUp') move(-1);
    else if (key === 'ArrowRight' && focused.ariaHasPopup) focused.click();
    else if (/^[a-z0-9]$/i.test(key) && !event.metaKey && !event.ctrlKey && !event.altKey) {
      // Typing a letter jumps to the next choice that starts with it.
      move(1, ({ textContent }) => textContent.toLowerCase().startsWith(key.toLowerCase()));
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };
  const rest = (next: typeof open) => {
    clearTimeout(resting.current);
    resting.current = setTimeout(() => setOpen((now) => (now?.index === next?.index ? now : next)), restTime);
  };

  return (
    <div ref={element} className="popup-menu" role="menu" aria-label={label} tabIndex={-1} onKeyDown={press} onMouseDown={keepKeyboard}>
      {isPhone && (
        <header>
          {onBack && (
            <button className="tool" aria-label="Back" onClick={onBack}>
              <Icon name="back" />
            </button>
          )}
          <b>{label}</b>
          <button className="tool" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
      )}
      {message && <p>{message}</p>}
      {choices.map(({ name, detail, colour, label: dot, picture, icon, run, choices: smaller, message: about, separate, isTicked, isOff }, index) => {
        const isOpen = open?.index === index;
        const button = (
          <button
            role={isTicked === undefined ? 'menuitem' : 'menuitemradio'}
            aria-checked={isTicked}
            aria-haspopup={smaller && 'menu'}
            aria-expanded={smaller && isOpen}
            className={separate ? 'separate' : undefined}
            disabled={isOff}
            onPointerEnter={({ pointerType }) => pointerType === 'mouse' && rest(smaller ? { index, isFocused: false } : null)}
            onClick={({ detail }) => {
              clearTimeout(resting.current);
              // Clicks from the keyboard have nothing to count.
              if (smaller) return setOpen({ index, isFocused: detail === 0 ? 'first' : true });
              onClose();
              run?.();
            }}
          >
            {colour || dot !== undefined ? (
              <span className="with-dot">
                <span className="dot" data-label={dot ?? undefined} style={{ background: colour ?? 'var(--label, var(--quiet-text))' }} />
                {name}
              </span>
            ) : picture !== undefined ? (
              <span className="with-dot">
                <Portrait picture={picture} />
                {name}
              </span>
            ) : icon ? (
              <span className="with-dot">
                <Icon name={icon} />
                {name}
              </span>
            ) : (
              name
            )}
            {(detail || smaller) && <span className="quiet" aria-hidden={!detail}>{detail ?? '›'}</span>}
          </button>
        );
        return (
          // Never reused for another choice, so a click can't land on something that's just appeared.
          <Fragment key={`${name} ${choices.slice(0, index).filter((other) => other.name === name).length}`}>
            {button}
            {smaller && isOpen && (
              <SmallerMenu
                label={name}
                choices={smaller}
                message={about}
                isFocused={open.isFocused}
                onClose={onClose}
                onEnter={() => clearTimeout(resting.current)}
                onBack={() => {
                  setOpen(null);
                  buttons().find((one) => one.ariaExpanded === 'true')?.focus();
                }}
              />
            )}
          </Fragment>
        );
      })}
    </div>
  );
}

/** Stops a tap on the menu from putting the on-screen keyboard away. */
const keepKeyboard = (event: MouseEvent) => isKeyboardUp(covered.value) && event.preventDefault();

function SmallerMenu({ onEnter, ...props }: Omit<PartProps, 'element'> & { onEnter: () => void }) {
  const holder = useRef<HTMLSpanElement>(null);
  const element = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const around = holder.current!.previousElementSibling!.getBoundingClientRect();
    const { style, offsetWidth, offsetHeight } = element.current!;
    // Beside the choice it came from, on whichever side has room.
    const isLeft = around.right + offsetWidth > innerWidth - 4;
    style.left = `${Math.max(4, isLeft ? around.left - offsetWidth : around.right)}px`;
    style.top = `${Math.max(4, Math.min(around.top - 5, innerHeight - offsetHeight - 4))}px`;
  }, []);
  return (
    <span ref={holder} onPointerEnter={onEnter}>
      <MenuPart {...props} element={element} />
    </span>
  );
}
